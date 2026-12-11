// Bestlink College of the Philippines - Attendance Monitoring System (AMS)
// Edge Function: hr-neon-sync
// Purpose: Syncs employee masterlist from Academic HR (Neon PostgreSQL) and pushes
//          daily faculty/employee attendance into Neon public."AttendanceLog".
// Security: Requires HR_NEON_DATABASE_URL in Supabase Secrets; never exposed to client.

import { serve } from "https://deno.land/std@0.177.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.39.0";
import pg from "npm:pg@8.13.1";

const { Pool } = pg;

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

function splitName(fullName: string | null | undefined): { first: string; last: string } {
  const clean = (fullName || "").trim();
  if (!clean) return { first: "Faculty", last: "Member" };
  const parts = clean.split(/\s+/);
  if (parts.length === 1) return { first: parts[0], last: "Faculty" };
  return { first: parts.slice(0, -1).join(" "), last: parts[parts.length - 1] };
}

function cleanNeonConnectionString(rawUrl: string): string {
  try {
    const parsed = new URL(rawUrl.trim());
    parsed.searchParams.delete("channel_binding");
    parsed.searchParams.delete("sslmode");
    return parsed.toString();
  } catch {
    return rawUrl.trim();
  }
}

serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
    const supabaseServiceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
    const rawNeonUrl = Deno.env.get("HR_NEON_DATABASE_URL") ?? "";

    if (!rawNeonUrl) {
      return jsonResponse(
        {
          success: false,
          error: "hr_neon_not_configured",
          message: "HR_NEON_DATABASE_URL secret is not configured in Supabase Edge Function Secrets.",
        },
        503
      );
    }

    const supabase = createClient(supabaseUrl, supabaseServiceKey);

    // Authorize: either internal service_role Bearer OR authenticated admin/super_admin JWT
    const authHeader = req.headers.get("authorization") || "";
    const bearerToken = authHeader.replace(/^Bearer\s+/i, "").trim();

    if (!bearerToken) {
      return jsonResponse({ success: false, error: "unauthorized", message: "Missing Authorization header." }, 401);
    }

    if (bearerToken !== supabaseServiceKey) {
      const { data: authData, error: authErr } = await supabase.auth.getUser(bearerToken);
      if (authErr || !authData?.user) {
        return jsonResponse({ success: false, error: "unauthorized", message: "Invalid or expired session token." }, 401);
      }
      const { data: actor } = await supabase
        .from("users")
        .select("role")
        .eq("id", authData.user.id)
        .maybeSingle();

      if (!actor || !["admin", "super_admin"].includes(actor.role)) {
        return jsonResponse({ success: false, error: "forbidden", message: "Admin or Super Admin role required." }, 403);
      }
    }

    const body = await req.json().catch(() => ({}));
    const action = String(body.action || "push_attendance").toLowerCase();
    const manilaToday = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Manila" }).format(new Date());
    const targetDate = String(body.date || manilaToday).slice(0, 10);
    const filterUserId = body.user_id ? String(body.user_id) : null;

    const pool = new Pool({
      connectionString: cleanNeonConnectionString(rawNeonUrl),
      ssl: { rejectUnauthorized: false },
      max: 2,
    });

    try {
      // ACTION 1: Pull Faculty & EmployeeRecord from Academic HR Neon DB into AMS users
      if (action === "pull_employees") {
        const facRes = await pool.query(
          `SELECT id, email, name, department, "roleType", "isSuspended" FROM public."Faculty" WHERE "isSuspended" = false`
        );
        const empRes = await pool.query(
          `SELECT "employeeNumber", "roleType", "firstName", "lastName", email, "facultyId", status FROM public."EmployeeRecord" WHERE status = 'ACTIVE'`
        );

        const empByEmail = new Map<string, any>();
        const empByFacId = new Map<string, any>();
        empRes.rows.forEach((e: any) => {
          if (e.email) empByEmail.set(String(e.email).trim().toLowerCase(), e);
          if (e.facultyId) empByFacId.set(String(e.facultyId), e);
        });

        let syncedCount = 0;
        let createdCount = 0;
        const amsUserIdByNeonFacId = new Map<string, string>();

        for (const fac of facRes.rows as any[]) {
          const cleanEmail = (fac.email || "").trim().toLowerCase();
          if (!cleanEmail) continue;

          const emp = empByFacId.get(fac.id) || empByEmail.get(cleanEmail);
          const fallbackNames = splitName(fac.name);
          const firstName = emp?.firstName || fallbackNames.first;
          const lastName = emp?.lastName || fallbackNames.last;
          const employeeNumber = emp?.employeeNumber || fac.id.slice(0, 16);
          const amsRole = (emp?.roleType || fac.roleType || "FACULTY").toUpperCase() === "STAFF" ? "non_teaching" : "teacher";

          const { data: existingUser } = await supabase
            .from("users")
            .select("id, employee_number")
            .ilike("email", cleanEmail)
            .maybeSingle();

          if (existingUser) {
            amsUserIdByNeonFacId.set(fac.id, existingUser.id);
            await supabase
              .from("users")
              .update({
                first_name: firstName,
                last_name: lastName,
                employee_number: existingUser.employee_number || employeeNumber,
                status: "active",
              })
              .eq("id", existingUser.id);
            syncedCount++;
          } else {
            const { data: createdAuth, error: createErr } = await supabase.auth.admin.createUser({
              email: cleanEmail,
              email_confirm: true,
              user_metadata: { role: amsRole, source: "academic_hr_neon" },
            });
            if (!createErr && createdAuth?.user?.id) {
              amsUserIdByNeonFacId.set(fac.id, createdAuth.user.id);
              await supabase.from("users").upsert(
                {
                  id: createdAuth.user.id,
                  role: amsRole,
                  first_name: firstName,
                  last_name: lastName,
                  email: cleanEmail,
                  employee_number: employeeNumber,
                  status: "active",
                },
                { onConflict: "id" }
              );
              createdCount++;
              syncedCount++;
            }
          }
        }

        // Sync APPROVED LeaveRequest rows from Neon HR into AMS attendance_summary as 'excused'
        let leavesSynced = 0;
        const leaveRes = await pool.query(
          `SELECT "facultyId", "startDate", "endDate", type, reason FROM public."LeaveRequest" WHERE upper(status) = 'APPROVED'`
        );
        for (const lv of leaveRes.rows as any[]) {
          const amsUid = amsUserIdByNeonFacId.get(lv.facultyId);
          if (!amsUid || !lv.startDate) continue;
          const start = new Date(lv.startDate);
          const end = lv.endDate ? new Date(lv.endDate) : start;
          for (let d = new Date(start); d <= end; d.setUTCDate(d.getUTCDate() + 1)) {
            const dateStr = d.toISOString().slice(0, 10);
            await supabase.from("attendance_summary").upsert(
              {
                user_id: amsUid,
                summary_date: dateStr,
                status: "excused",
                minutes_late: 0,
                scan_method: "hr_leave",
              },
              { onConflict: "user_id,summary_date" }
            );
            leavesSynced++;
          }
        }

        return jsonResponse({
          success: true,
          action: "pull_employees",
          synced_count: syncedCount,
          created_count: createdCount,
          leaves_synced: leavesSynced,
          hr_faculty_total: facRes.rows.length,
        });
      }

      // ACTION 1b: Push Faculty Class Schedule to Neon "ClassSchedule"
      if (action === "push_schedule") {
        const teacherId = String(body.teacher_id || "").trim();
        const sectionName = String(body.section_name || "").trim();
        const day = String(body.day || "Monday").trim();
        const startTime = String(body.start_time || "08:00").trim();
        const endTime = String(body.end_time || "10:00").trim();
        const room = body.room ? String(body.room).trim() : null;
        const building = body.building ? String(body.building).trim() : null;

        if (!teacherId) {
          return jsonResponse({ success: false, error: "missing_teacher", message: "teacher_id is required." }, 400);
        }

        const { data: teacherRow } = await supabase
          .from("users")
          .select("id, email, employee_number, first_name, last_name, role")
          .eq("id", teacherId)
          .maybeSingle();

        if (!teacherRow?.email) {
          return jsonResponse({ success: false, error: "teacher_not_found", message: "Teacher record not found in AMS." }, 404);
        }

        const emailKey = teacherRow.email.trim().toLowerCase();
        const facLookup = await pool.query(`SELECT id FROM public."Faculty" WHERE lower(email) = $1 LIMIT 1`, [emailKey]);
        let neonFacultyId = facLookup.rows[0]?.id;

        if (!neonFacultyId) {
          neonFacultyId = `ams_fac_${crypto.randomUUID().replace(/-/g, "").slice(0, 17)}`;
          const empId = `ams_emp_${crypto.randomUUID().replace(/-/g, "").slice(0, 17)}`;
          const fullName = `${teacherRow.first_name || "Faculty"} ${teacherRow.last_name || "Member"}`.trim();
          const empNum = (teacherRow.employee_number || `AMS-${neonFacultyId.slice(-6).toUpperCase()}`).trim();
          const roleType = (teacherRow.role || "").toLowerCase() === "non_teaching" ? "STAFF" : "FACULTY";

          await pool.query(
            `INSERT INTO public."Faculty"
               (id, email, password, name, department, "createdAt", "updatedAt", "isSuspended", "emailVerified", "identityVerified", "isOnboarded", "phoneVerified", "lastActive", "roleType")
             VALUES ($1, $2, 'ams_synced_account', $3, 'Academic Faculty', now(), now(), false, true, false, true, false, now(), $4)`,
            [neonFacultyId, emailKey, fullName, roleType]
          );
          await pool.query(
            `INSERT INTO public."EmployeeRecord"
               (id, "employeeNumber", "roleType", "firstName", "lastName", email, "employmentType", status, "facultyId", "createdAt", "updatedAt")
             VALUES ($1, $2, $3, $4, $5, $6, 'FULL_TIME', 'ACTIVE', $7, now(), now())`,
            [empId, empNum, roleType, teacherRow.first_name || "Faculty", teacherRow.last_name || "Member", emailKey, neonFacultyId]
          );
        }

        if (sectionName) {
          await pool.query(
            `DELETE FROM public."ClassSchedule" WHERE section = $1 AND id LIKE 'ams_sched_%'`,
            [sectionName]
          );
        }

        const schedId = `ams_sched_${crypto.randomUUID().replace(/-/g, "").slice(0, 16)}`;
        await pool.query(
          `INSERT INTO public."ClassSchedule"
             (id, "facultyId", day, "startTime", "endTime", section, building, room, "approvalStatus", "approvedAt", "createdAt", "updatedAt")
           VALUES
             ($1, $2, $3, $4, $5, $6, $7, $8, 'APPROVED', now(), now(), now())`,
          [schedId, neonFacultyId, day, startTime, endTime, sectionName || null, building, room]
        );

        return jsonResponse({
          success: true,
          action: "push_schedule",
          schedule_id: schedId,
          faculty_id: neonFacultyId,
          day,
          start_time: startTime,
          end_time: endTime,
          section: sectionName,
        });
      }

      // ACTION 2: Push daily attendance from AMS attendance_summary (+ attendance_logs fallback) to Neon "AttendanceLog"
      let summaryQuery = supabase
        .from("attendance_summary")
        .select(`
          user_id,
          summary_date,
          time_in,
          time_out,
          status,
          minutes_late,
          scan_method,
          user:users!user_id ( id, email, employee_number, role, first_name, last_name ),
          device:scan_devices!device_id ( device_code, location )
        `)
        .eq("summary_date", targetDate);

      if (filterUserId) {
        summaryQuery = summaryQuery.eq("user_id", filterUserId);
      }

      const { data: summaries, error: sumErr } = await summaryQuery;
      if (sumErr) throw sumErr;

      const byUser = new Map<string, any>();
      (summaries || []).forEach((r: any) => {
        if (["teacher", "faculty", "non_teaching"].includes((r.user?.role || "").toLowerCase())) {
          byUser.set(r.user_id, r);
        }
      });

      // Fallback/merge from raw attendance_logs for the target date
      let logsQuery = supabase
        .from("attendance_logs")
        .select(`
          teacher_id,
          scanned_at,
          event_type,
          status,
          scan_method,
          user:users!teacher_id ( id, email, employee_number, role, first_name, last_name ),
          device:scan_devices!device_id ( device_code, location )
        `)
        .not("teacher_id", "is", null)
        .gte("scanned_at", `${targetDate}T00:00:00+08:00`)
        .lte("scanned_at", `${targetDate}T23:59:59+08:00`);

      if (filterUserId) {
        logsQuery = logsQuery.eq("teacher_id", filterUserId);
      }

      const { data: rawLogs } = await logsQuery;
      (rawLogs || []).forEach((l: any) => {
        if (!l.teacher_id) return;
        const existingSummary = byUser.get(l.teacher_id);
        if (existingSummary && ["absent", "excused", "leave", "on_leave", "ob"].includes((existingSummary.status || "").toLowerCase())) {
          return;
        }
        const cur = existingSummary || {
          user_id: l.teacher_id,
          summary_date: targetDate,
          time_in: null,
          time_out: null,
          status: l.status || "present",
          scan_method: l.scan_method || "rfid",
          user: l.user,
          device: l.device,
        };
        if (l.event_type === "time_out") {
          cur.time_out = l.scanned_at;
        } else if (!cur.time_in && !["absent", "excused", "leave", "on_leave"].includes((l.status || "").toLowerCase())) {
          cur.time_in = l.scanned_at;
          cur.status = l.status || cur.status;
        }
        byUser.set(l.teacher_id, cur);
      });

      const personnelRows = [...byUser.values()];

      // Resolve assigned section/room per teacher for Neon "AttendanceLog".room
      const { data: tsRows } = await supabase
        .from("teacher_sections")
        .select("teacher_id, subject, sections:section_id(name)");
      const assignedRoomByUser = new Map<string, string>();
      (tsRows || []).forEach((t: any) => {
        if (t.teacher_id && t.sections?.name) {
          assignedRoomByUser.set(t.teacher_id, `${t.sections.name} - ${t.subject || "Class"}`);
        }
      });

      // Load Neon Faculty + EmployeeRecord map for matching
      const facRes = await pool.query(`SELECT id, email FROM public."Faculty"`);
      const empRes = await pool.query(
        `SELECT "employeeNumber", email, "facultyId" FROM public."EmployeeRecord"`
      );

      const facIdByEmail = new Map<string, string>();
      facRes.rows.forEach((f: any) => {
        if (f.email) facIdByEmail.set(String(f.email).trim().toLowerCase(), f.id);
      });

      const facIdByEmpNum = new Map<string, string>();
      empRes.rows.forEach((e: any) => {
        const resolvedFacId = e.facultyId || (e.email ? facIdByEmail.get(String(e.email).trim().toLowerCase()) : undefined);
        if (e.employeeNumber && resolvedFacId) {
          facIdByEmpNum.set(String(e.employeeNumber).trim().toLowerCase(), resolvedFacId);
        }
      });

      let pushedCount = 0;
      let createdEmployeesCount = 0;

      for (const row of personnelRows) {
        const emailKey = (row.user?.email || "").trim().toLowerCase();
        const empKey = (row.user?.employee_number || "").trim().toLowerCase();
        if (!emailKey) continue;

        let neonFacultyId = facIdByEmail.get(emailKey) || facIdByEmpNum.get(empKey);

        // Auto-register AMS teacher/faculty/non_teaching into Neon "Faculty" + "EmployeeRecord" if not yet present
        if (!neonFacultyId) {
          const newFacId = `ams_fac_${crypto.randomUUID().replace(/-/g, "").slice(0, 17)}`;
          const newEmpId = `ams_emp_${crypto.randomUUID().replace(/-/g, "").slice(0, 17)}`;
          const firstName = (row.user?.first_name || "Faculty").trim();
          const lastName = (row.user?.last_name || "Member").trim();
          const fullName = `${firstName} ${lastName}`.trim();
          const empNum = (row.user?.employee_number || `AMS-${newFacId.slice(-6).toUpperCase()}`).trim();
          const roleType = (row.user?.role || "").toLowerCase() === "non_teaching" ? "STAFF" : "FACULTY";

          await pool.query(
            `INSERT INTO public."Faculty"
               (id, email, password, name, department, "createdAt", "updatedAt", "isSuspended", "emailVerified", "identityVerified", "isOnboarded", "phoneVerified", "lastActive", "roleType")
             VALUES
               ($1, $2, 'ams_synced_account', $3, 'Academic Faculty', now(), now(), false, true, false, true, false, now(), $4)`,
            [newFacId, emailKey, fullName, roleType]
          );

          await pool.query(
            `INSERT INTO public."EmployeeRecord"
               (id, "employeeNumber", "roleType", "firstName", "lastName", email, "employmentType", status, "facultyId", "createdAt", "updatedAt")
             VALUES
               ($1, $2, $3, $4, $5, $6, 'FULL_TIME', 'ACTIVE', $7, now(), now())`,
            [newEmpId, empNum, roleType, firstName, lastName, emailKey, newFacId]
          );

          neonFacultyId = newFacId;
          facIdByEmail.set(emailKey, newFacId);
          facIdByEmpNum.set(empNum.toLowerCase(), newFacId);
          createdEmployeesCount++;
        }

        const st = (row.status || "present").toLowerCase();
        const isAbsentOrLeave = ["absent", "excused", "leave", "on_leave", "ob"].includes(st);
        const checkInAt = (!isAbsentOrLeave && row.time_in) ? new Date(row.time_in).toISOString() : null;
        const checkOutAt = (!isAbsentOrLeave && row.time_out) ? new Date(row.time_out).toISOString() : null;

        let minutesWorked = 0;
        if (!isAbsentOrLeave && row.time_in && row.time_out) {
          minutesWorked = Math.max(0, Math.round((new Date(row.time_out).getTime() - new Date(row.time_in).getTime()) / 60000));
        }

        let roomLabel = row.device?.location || row.device?.device_code || assignedRoomByUser.get(row.user_id) || "AMS Gate / QR";
        let roomVerified = true;
        if (st === "absent") {
          roomLabel = "ABSENT - Missed Shift";
          roomVerified = false;
          minutesWorked = 0;
        } else if (isAbsentOrLeave) {
          roomLabel = "LEAVE / EXCUSED - Approved Leave / OB";
          roomVerified = true;
          minutesWorked = 0;
        }

        const existingRes = await pool.query(
          `SELECT id FROM public."AttendanceLog" WHERE "facultyId" = $1 AND date::date = $2::date LIMIT 1`,
          [neonFacultyId, targetDate]
        );

        if (existingRes.rows.length > 0) {
          if (isAbsentOrLeave) {
            await pool.query(
              `UPDATE public."AttendanceLog"
               SET "checkInAt" = NULL,
                   "checkOutAt" = NULL,
                   room = $2,
                   "roomVerified" = $3,
                   "minutesWorked" = 0,
                   "updatedAt" = now()
               WHERE id = $1`,
              [existingRes.rows[0].id, roomLabel, roomVerified]
            );
          } else {
            await pool.query(
              `UPDATE public."AttendanceLog"
               SET "checkInAt" = COALESCE($2::timestamp, "checkInAt"),
                   "checkOutAt" = COALESCE($3::timestamp, "checkOutAt"),
                   room = $4,
                   "roomVerified" = $5,
                   "minutesWorked" = $6,
                   "updatedAt" = now()
               WHERE id = $1`,
              [existingRes.rows[0].id, checkInAt, checkOutAt, roomLabel, roomVerified, minutesWorked]
            );
          }
        } else {
          const newId = `ams_${crypto.randomUUID().replace(/-/g, "").slice(0, 21)}`;
          await pool.query(
            `INSERT INTO public."AttendanceLog"
               (id, "facultyId", date, "checkInAt", "checkOutAt", room, "roomVerified", "minutesWorked", "createdAt", "updatedAt")
             VALUES
               ($1, $2, ($3 || ' 00:00:00')::timestamp, $4::timestamp, $5::timestamp, $6, $7, $8, now(), now())`,
            [newId, neonFacultyId, targetDate, checkInAt, checkOutAt, roomLabel, roomVerified, minutesWorked]
          );
        }

        pushedCount++;
      }

      return jsonResponse({
        success: true,
        action: "push_attendance",
        date: targetDate,
        pushed_count: pushedCount,
        created_employees_count: createdEmployeesCount,
        skipped_unmatched: 0,
      });
    } finally {
      await pool.end();
    }
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error("[hr-neon-sync] Error:", err);
    return jsonResponse({ success: false, error: "sync_failed", message: msg }, 500);
  }
});
