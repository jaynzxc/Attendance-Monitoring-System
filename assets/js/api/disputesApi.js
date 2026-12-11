/**
 * disputesApi.js - Attendance Disputes Service
 * Bestlink College of the Philippines - Attendance Monitoring System (AMS)
 */

import { getSupabase } from '../lib/supabaseClient.js';

export const disputesApi = {
  /**
   * Fetches attendance disputes with optional status and user filtering.
   * @param {Object} [filters]
   * @param {string|null} [filters.status]
   * @param {string|null} [filters.userId]
   */
  async getDisputes({ status = null, userId = null } = {}) {
    const sb = getSupabase();
    if (!sb) return [];

    try {
      let query = sb
        .from('attendance_disputes')
        .select(`
          id,
          user_id,
          attendance_log_id,
          dispute_date,
          dispute_type,
          requested_status,
          reason,
          attachment_url,
          status,
          reviewed_by,
          reviewer_notes,
          reviewed_at,
          created_at,
          user:users!user_id ( id, first_name, last_name, role, student_number, employee_number )
        `);

      if (status && status !== 'all') {
        query = query.eq('status', status.toLowerCase());
      }
      if (userId) {
        query = query.eq('user_id', userId);
      }

      const { data, error } = await query.order('created_at', { ascending: false });
      if (error) throw error;
      return Array.isArray(data) ? data : [];
    } catch (err) {
      console.error('[disputesApi] getDisputes error:', err);
      return [];
    }
  },

  /**
   * Submits a new attendance dispute for a missed scan or incorrect status.
   */
  async submitDispute({
    userId,
    attendanceLogId = null,
    disputeDate,
    disputeType = 'wrong_status',
    requestedStatus = 'present',
    reason
  }) {
    const sb = getSupabase();
    if (!sb) throw new Error('Supabase client unavailable');

    const { data, error } = await sb
      .from('attendance_disputes')
      .insert([{
        user_id: userId,
        attendance_log_id: attendanceLogId || null,
        dispute_date: disputeDate,
        dispute_type: disputeType,
        requested_status: requestedStatus,
        reason: (reason || '').trim(),
        status: 'pending'
      }])
      .select()
      .single();

    if (error) throw error;
    return data;
  },

  /**
   * Reviews an attendance dispute via transactional RPC fn_review_attendance_dispute.
   */
  async reviewDispute(disputeId, action, reviewerNotes = '') {
    const sb = getSupabase();
    if (!sb) throw new Error('Supabase client unavailable');

    const { data, error } = await sb.rpc('fn_review_attendance_dispute', {
      p_dispute_id: disputeId,
      p_action: action.toLowerCase(),
      p_reviewer_notes: reviewerNotes
    });

    if (error) throw error;
    if (data && data.success === false) {
      throw new Error(data.error || 'Failed to review dispute');
    }
    return data;
  }
};
