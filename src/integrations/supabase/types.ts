export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "14.5"
  }
  public: {
    Tables: {
      activities: {
        Row: {
          assigned_to: string | null
          completed: boolean | null
          completed_at: string | null
          contact_name: string | null
          created_at: string
          description: string | null
          due_date: string | null
          employee_remarks: string | null
          id: string
          task_status: string
          title: string
          type: Database["public"]["Enums"]["activity_type"]
          updated_at: string
          user_id: string
        }
        Insert: {
          assigned_to?: string | null
          completed?: boolean | null
          completed_at?: string | null
          contact_name?: string | null
          created_at?: string
          description?: string | null
          due_date?: string | null
          employee_remarks?: string | null
          id?: string
          task_status?: string
          title: string
          type?: Database["public"]["Enums"]["activity_type"]
          updated_at?: string
          user_id: string
        }
        Update: {
          assigned_to?: string | null
          completed?: boolean | null
          completed_at?: string | null
          contact_name?: string | null
          created_at?: string
          description?: string | null
          due_date?: string | null
          employee_remarks?: string | null
          id?: string
          task_status?: string
          title?: string
          type?: Database["public"]["Enums"]["activity_type"]
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      attendance: {
        Row: {
          check_in: string | null
          check_out: string | null
          created_at: string
          date: string
          id: string
          location_in: string | null
          location_out: string | null
          notes: string | null
          status: string
          type: string
          updated_at: string
          user_id: string
        }
        Insert: {
          check_in?: string | null
          check_out?: string | null
          created_at?: string
          date?: string
          id?: string
          location_in?: string | null
          location_out?: string | null
          notes?: string | null
          status?: string
          type?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          check_in?: string | null
          check_out?: string | null
          created_at?: string
          date?: string
          id?: string
          location_in?: string | null
          location_out?: string | null
          notes?: string | null
          status?: string
          type?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      campaigns: {
        Row: {
          budget: number | null
          conversions: number | null
          created_at: string
          description: string | null
          end_date: string | null
          id: string
          leads_generated: number | null
          name: string
          revenue: number | null
          spent: number | null
          start_date: string | null
          status: string
          type: string
          updated_at: string
          user_id: string
        }
        Insert: {
          budget?: number | null
          conversions?: number | null
          created_at?: string
          description?: string | null
          end_date?: string | null
          id?: string
          leads_generated?: number | null
          name: string
          revenue?: number | null
          spent?: number | null
          start_date?: string | null
          status?: string
          type?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          budget?: number | null
          conversions?: number | null
          created_at?: string
          description?: string | null
          end_date?: string | null
          id?: string
          leads_generated?: number | null
          name?: string
          revenue?: number | null
          spent?: number | null
          start_date?: string | null
          status?: string
          type?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      categories: {
        Row: {
          created_at: string
          id: string
          is_active: boolean
          name: string
          type: string
          updated_at: string
          user_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          is_active?: boolean
          name: string
          type?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          is_active?: boolean
          name?: string
          type?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      complaints: {
        Row: {
          assigned_to: string | null
          category: string | null
          contact_email: string | null
          contact_name: string | null
          contact_phone: string | null
          created_at: string
          description: string | null
          id: string
          priority: string
          resolution: string | null
          resolved_at: string | null
          status: string
          title: string
          updated_at: string
          user_id: string
        }
        Insert: {
          assigned_to?: string | null
          category?: string | null
          contact_email?: string | null
          contact_name?: string | null
          contact_phone?: string | null
          created_at?: string
          description?: string | null
          id?: string
          priority?: string
          resolution?: string | null
          resolved_at?: string | null
          status?: string
          title: string
          updated_at?: string
          user_id: string
        }
        Update: {
          assigned_to?: string | null
          category?: string | null
          contact_email?: string | null
          contact_name?: string | null
          contact_phone?: string | null
          created_at?: string
          description?: string | null
          id?: string
          priority?: string
          resolution?: string | null
          resolved_at?: string | null
          status?: string
          title?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      contacts: {
        Row: {
          company: string | null
          created_at: string
          email: string | null
          id: string
          last_contact: string | null
          name: string
          phone: string | null
          position: string | null
          tags: string[] | null
          updated_at: string
          user_id: string
        }
        Insert: {
          company?: string | null
          created_at?: string
          email?: string | null
          id?: string
          last_contact?: string | null
          name: string
          phone?: string | null
          position?: string | null
          tags?: string[] | null
          updated_at?: string
          user_id: string
        }
        Update: {
          company?: string | null
          created_at?: string
          email?: string | null
          id?: string
          last_contact?: string | null
          name?: string
          phone?: string | null
          position?: string | null
          tags?: string[] | null
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      custom_fields: {
        Row: {
          created_at: string
          field_name: string
          field_options: Json | null
          field_type: string
          id: string
          is_active: boolean
          is_required: boolean
          module: string
          sort_order: number
          updated_at: string
          user_id: string
        }
        Insert: {
          created_at?: string
          field_name: string
          field_options?: Json | null
          field_type?: string
          id?: string
          is_active?: boolean
          is_required?: boolean
          module?: string
          sort_order?: number
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          field_name?: string
          field_options?: Json | null
          field_type?: string
          id?: string
          is_active?: boolean
          is_required?: boolean
          module?: string
          sort_order?: number
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      daily_reports: {
        Row: {
          blockers: string | null
          created_at: string
          hours_worked: number | null
          id: string
          notes: string | null
          report_date: string
          tasks_completed: string | null
          tasks_pending: string | null
          updated_at: string
          user_id: string
        }
        Insert: {
          blockers?: string | null
          created_at?: string
          hours_worked?: number | null
          id?: string
          notes?: string | null
          report_date?: string
          tasks_completed?: string | null
          tasks_pending?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          blockers?: string | null
          created_at?: string
          hours_worked?: number | null
          id?: string
          notes?: string | null
          report_date?: string
          tasks_completed?: string | null
          tasks_pending?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      dashboard_columns: {
        Row: {
          column_name: string
          created_at: string
          id: string
          is_visible: boolean
          module: string
          sort_order: number
          updated_at: string
          user_id: string
        }
        Insert: {
          column_name: string
          created_at?: string
          id?: string
          is_visible?: boolean
          module?: string
          sort_order?: number
          updated_at?: string
          user_id: string
        }
        Update: {
          column_name?: string
          created_at?: string
          id?: string
          is_visible?: boolean
          module?: string
          sort_order?: number
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      deals: {
        Row: {
          company: string | null
          contact_name: string | null
          created_at: string
          expected_close: string | null
          id: string
          probability: number | null
          progress: number | null
          stage: Database["public"]["Enums"]["deal_stage"]
          title: string
          updated_at: string
          user_id: string
          value: number | null
        }
        Insert: {
          company?: string | null
          contact_name?: string | null
          created_at?: string
          expected_close?: string | null
          id?: string
          probability?: number | null
          progress?: number | null
          stage?: Database["public"]["Enums"]["deal_stage"]
          title: string
          updated_at?: string
          user_id: string
          value?: number | null
        }
        Update: {
          company?: string | null
          contact_name?: string | null
          created_at?: string
          expected_close?: string | null
          id?: string
          probability?: number | null
          progress?: number | null
          stage?: Database["public"]["Enums"]["deal_stage"]
          title?: string
          updated_at?: string
          user_id?: string
          value?: number | null
        }
        Relationships: []
      }
      digilocker_verifications: {
        Row: {
          created_at: string
          date_of_birth: string | null
          document_number: string | null
          document_type: string
          document_url: string | null
          full_name: string | null
          id: string
          remarks: string | null
          updated_at: string
          user_id: string
          verification_status: string
          verified_at: string | null
          verified_by: string | null
        }
        Insert: {
          created_at?: string
          date_of_birth?: string | null
          document_number?: string | null
          document_type?: string
          document_url?: string | null
          full_name?: string | null
          id?: string
          remarks?: string | null
          updated_at?: string
          user_id: string
          verification_status?: string
          verified_at?: string | null
          verified_by?: string | null
        }
        Update: {
          created_at?: string
          date_of_birth?: string | null
          document_number?: string | null
          document_type?: string
          document_url?: string | null
          full_name?: string | null
          id?: string
          remarks?: string | null
          updated_at?: string
          user_id?: string
          verification_status?: string
          verified_at?: string | null
          verified_by?: string | null
        }
        Relationships: []
      }
      email_settings: {
        Row: {
          created_at: string
          from_email: string | null
          from_name: string | null
          id: string
          is_active: boolean
          smtp_host: string | null
          smtp_password: string | null
          smtp_port: number | null
          smtp_user: string | null
          updated_at: string
          user_id: string
        }
        Insert: {
          created_at?: string
          from_email?: string | null
          from_name?: string | null
          id?: string
          is_active?: boolean
          smtp_host?: string | null
          smtp_password?: string | null
          smtp_port?: number | null
          smtp_user?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          from_email?: string | null
          from_name?: string | null
          id?: string
          is_active?: boolean
          smtp_host?: string | null
          smtp_password?: string | null
          smtp_port?: number | null
          smtp_user?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      expense_heads: {
        Row: {
          created_at: string
          description: string | null
          id: string
          is_active: boolean
          name: string
          updated_at: string
          user_id: string
        }
        Insert: {
          created_at?: string
          description?: string | null
          id?: string
          is_active?: boolean
          name: string
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          description?: string | null
          id?: string
          is_active?: boolean
          name?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      holidays: {
        Row: {
          created_at: string
          created_by: string | null
          date: string
          description: string | null
          id: string
          title: string
          type: string
          updated_at: string
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          date: string
          description?: string | null
          id?: string
          title: string
          type?: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          date?: string
          description?: string | null
          id?: string
          title?: string
          type?: string
          updated_at?: string
        }
        Relationships: []
      }
      lead_sources: {
        Row: {
          created_at: string
          id: string
          is_active: boolean
          name: string
          updated_at: string
          user_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          is_active?: boolean
          name: string
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          is_active?: boolean
          name?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      leads: {
        Row: {
          assign_date: string | null
          lost_date: string | null
          lost_reason: string | null
          temperature: string | null
          in_shared_pool: boolean | null
          claimed_from_pool: boolean | null
          address: string | null
          assigned_to: string | null
          budget: string | null
          business_status: string | null
          company: string | null
          created_at: string
          cx_comment: string | null
          email: string | null
          id: string
          lead_type: string | null
          name: string
          next_call_date: string | null
          phone: string | null
          remark: string | null
          source: string | null
          stage: string | null
          status: Database["public"]["Enums"]["lead_status"]
          sub_stage: string | null
          updated_at: string
          user_id: string
          value: number | null
        }
        Insert: {
          assign_date?: string | null
          lost_date?: string | null
          lost_reason?: string | null
          temperature?: string | null
          in_shared_pool?: boolean | null
          claimed_from_pool?: boolean | null
          address?: string | null
          assigned_to?: string | null
          budget?: string | null
          business_status?: string | null
          company?: string | null
          created_at?: string
          cx_comment?: string | null
          email?: string | null
          id?: string
          lead_type?: string | null
          name: string
          next_call_date?: string | null
          phone?: string | null
          remark?: string | null
          source?: string | null
          stage?: string | null
          status?: Database["public"]["Enums"]["lead_status"]
          sub_stage?: string | null
          updated_at?: string
          user_id: string
          value?: number | null
        }
        Update: {
          assign_date?: string | null
          lost_date?: string | null
          lost_reason?: string | null
          temperature?: string | null
          in_shared_pool?: boolean | null
          claimed_from_pool?: boolean | null
          address?: string | null
          assigned_to?: string | null
          budget?: string | null
          business_status?: string | null
          company?: string | null
          created_at?: string
          cx_comment?: string | null
          email?: string | null
          id?: string
          lead_type?: string | null
          name?: string
          next_call_date?: string | null
          phone?: string | null
          remark?: string | null
          source?: string | null
          stage?: string | null
          status?: Database["public"]["Enums"]["lead_status"]
          sub_stage?: string | null
          updated_at?: string
          user_id?: string
          value?: number | null
        }
        Relationships: []
      }
      modules: {
        Row: {
          created_at: string
          id: string
          is_enabled: boolean
          name: string
          slug: string
          sort_order: number
          updated_at: string
          user_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          is_enabled?: boolean
          name: string
          slug: string
          sort_order?: number
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          is_enabled?: boolean
          name?: string
          slug?: string
          sort_order?: number
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      notifications: {
        Row: {
          created_at: string
          id: string
          is_read: boolean
          link: string | null
          message: string | null
          title: string
          type: string
          user_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          is_read?: boolean
          link?: string | null
          message?: string | null
          title: string
          type?: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          is_read?: boolean
          link?: string | null
          message?: string | null
          title?: string
          type?: string
          user_id?: string
        }
        Relationships: []
      }
      profiles: {
        Row: {
          admin_notes: string | null
          avatar_url: string | null
          created_at: string
          department: string | null
          display_name: string | null
          email: string | null
          employee_status: string | null
          id: string
          job_title: string | null
          phone: string | null
          updated_at: string
          user_id: string
        }
        Insert: {
          admin_notes?: string | null
          avatar_url?: string | null
          created_at?: string
          department?: string | null
          display_name?: string | null
          email?: string | null
          employee_status?: string | null
          id?: string
          job_title?: string | null
          phone?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          admin_notes?: string | null
          avatar_url?: string | null
          created_at?: string
          department?: string | null
          display_name?: string | null
          email?: string | null
          employee_status?: string | null
          id?: string
          job_title?: string | null
          phone?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      services: {
        Row: {
          created_at: string
          description: string | null
          id: string
          is_active: boolean
          name: string
          price: number | null
          unit: string | null
          updated_at: string
          user_id: string
        }
        Insert: {
          created_at?: string
          description?: string | null
          id?: string
          is_active?: boolean
          name: string
          price?: number | null
          unit?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          description?: string | null
          id?: string
          is_active?: boolean
          name?: string
          price?: number | null
          unit?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      templates: {
        Row: {
          body: string | null
          created_at: string
          id: string
          is_active: boolean
          name: string
          subject: string | null
          type: string
          updated_at: string
          user_id: string
        }
        Insert: {
          body?: string | null
          created_at?: string
          id?: string
          is_active?: boolean
          name: string
          subject?: string | null
          type?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          body?: string | null
          created_at?: string
          id?: string
          is_active?: boolean
          name?: string
          subject?: string | null
          type?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      terms_conditions: {
        Row: {
          content: string
          created_at: string
          id: string
          is_active: boolean
          is_default: boolean
          title: string
          updated_at: string
          user_id: string
        }
        Insert: {
          content: string
          created_at?: string
          id?: string
          is_active?: boolean
          is_default?: boolean
          title: string
          updated_at?: string
          user_id: string
        }
        Update: {
          content?: string
          created_at?: string
          id?: string
          is_active?: boolean
          is_default?: boolean
          title?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      lead_activity_log: {
        Row: {
          action: string
          created_at: string
          details: string | null
          id: string
          lead_id: string
          user_id: string | null
        }
        Insert: {
          action: string
          created_at?: string
          details?: string | null
          id?: string
          lead_id: string
          user_id?: string | null
        }
        Update: {
          action?: string
          created_at?: string
          details?: string | null
          id?: string
          lead_id?: string
          user_id?: string | null
        }
        Relationships: []
      }
      lead_comments: {
        Row: {
          id: string
          lead_id: string
          user_id: string | null
          comment: string
          call_outcome: string | null
          next_call_date: string | null
          created_at: string
        }
        Insert: {
          id?: string
          lead_id: string
          user_id?: string | null
          comment: string
          call_outcome?: string | null
          next_call_date?: string | null
          created_at?: string
        }
        Update: {
          id?: string
          lead_id?: string
          user_id?: string | null
          comment?: string
          call_outcome?: string | null
          next_call_date?: string | null
          created_at?: string
        }
        Relationships: []
      }
      user_roles: {
        Row: {
          created_at: string
          id: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          role?: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          role?: Database["public"]["Enums"]["app_role"]
          user_id?: string
        }
        Relationships: []
      }
      weekly_reports: {
        Row: {
          achievements: string | null
          challenges: string | null
          created_at: string
          id: string
          next_week_plan: string | null
          summary: string | null
          total_hours: number | null
          updated_at: string
          user_id: string
          week_start: string
        }
        Insert: {
          achievements?: string | null
          challenges?: string | null
          created_at?: string
          id?: string
          next_week_plan?: string | null
          summary?: string | null
          total_hours?: number | null
          updated_at?: string
          user_id: string
          week_start: string
        }
        Update: {
          achievements?: string | null
          challenges?: string | null
          created_at?: string
          id?: string
          next_week_plan?: string | null
          summary?: string | null
          total_hours?: number | null
          updated_at?: string
          user_id?: string
          week_start?: string
        }
        Relationships: []
      }
      agreements: {
        Row: {
          agreement_type: string
          created_at: string
          file_url: string | null
          id: string
          project_id: string
          sent_date: string | null
          signed_date: string | null
          signed_file_url: string | null
          status: string
          title: string
          updated_at: string
        }
        Insert: {
          agreement_type: string
          created_at?: string
          file_url?: string | null
          id?: string
          project_id: string
          sent_date?: string | null
          signed_date?: string | null
          signed_file_url?: string | null
          status?: string
          title: string
          updated_at?: string
        }
        Update: {
          agreement_type?: string
          created_at?: string
          file_url?: string | null
          id?: string
          project_id?: string
          sent_date?: string | null
          signed_date?: string | null
          signed_file_url?: string | null
          status?: string
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "agreements_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
      }
      client_communications: {
        Row: {
          attachment_url: string | null
          communication_date: string
          communication_type: string
          id: string
          message: string | null
          next_followup_date: string | null
          project_id: string
          subject: string | null
          user_id: string | null
        }
        Insert: {
          attachment_url?: string | null
          communication_date?: string
          communication_type: string
          id?: string
          message?: string | null
          next_followup_date?: string | null
          project_id: string
          subject?: string | null
          user_id?: string | null
        }
        Update: {
          attachment_url?: string | null
          communication_date?: string
          communication_type?: string
          id?: string
          message?: string | null
          next_followup_date?: string | null
          project_id?: string
          subject?: string | null
          user_id?: string | null
        }
        Relationships: []
      }
      communications: {
        Row: {
          communication_type: string
          created_at: string
          id: string
          message: string | null
          project_id: string
          user_id: string | null
        }
        Insert: {
          communication_type: string
          created_at?: string
          id?: string
          message?: string | null
          project_id: string
          user_id?: string | null
        }
        Update: {
          communication_type?: string
          created_at?: string
          id?: string
          message?: string | null
          project_id?: string
          user_id?: string | null
        }
        Relationships: []
      }
      departments: {
        Row: {
          created_at: string
          id: string
          name: string
        }
        Insert: {
          created_at?: string
          id?: string
          name: string
        }
        Update: {
          created_at?: string
          id?: string
          name?: string
        }
        Relationships: []
      }
      employees: {
        Row: {
          avatar_url: string | null
          created_at: string
          department: string
          email: string
          id: string
          is_active: boolean
          name: string
          role: string
        }
        Insert: {
          avatar_url?: string | null
          created_at?: string
          department?: string
          email: string
          id?: string
          is_active?: boolean
          name: string
          role?: string
        }
        Update: {
          avatar_url?: string | null
          created_at?: string
          department?: string
          email?: string
          id?: string
          is_active?: boolean
          name?: string
          role?: string
        }
        Relationships: []
      }
      internal_messages: {
        Row: {
          created_at: string
          id: string
          is_read: boolean
          message: string
          receiver_email: string
          sender_email: string
        }
        Insert: {
          created_at?: string
          id?: string
          is_read?: boolean
          message: string
          receiver_email: string
          sender_email: string
        }
        Update: {
          created_at?: string
          id?: string
          is_read?: boolean
          message?: string
          receiver_email?: string
          sender_email?: string
        }
        Relationships: []
      }
      it_team_members: {
        Row: {
          active: boolean
          created_at: string
          email: string
          id: string
          name: string
          role: string | null
        }
        Insert: {
          active?: boolean
          created_at?: string
          email: string
          id?: string
          name: string
          role?: string | null
        }
        Update: {
          active?: boolean
          created_at?: string
          email?: string
          id?: string
          name?: string
          role?: string | null
        }
        Relationships: []
      }
      manufacturing_tracker: {
        Row: {
          completion_date: string | null
          created_at: string
          file_url: string | null
          id: string
          project_id: string
          remarks: string | null
          responsible_person: string | null
          stage: string
          start_date: string | null
          status: string
          updated_at: string
        }
        Insert: {
          completion_date?: string | null
          created_at?: string
          file_url?: string | null
          id?: string
          project_id: string
          remarks?: string | null
          responsible_person?: string | null
          stage: string
          start_date?: string | null
          status?: string
          updated_at?: string
        }
        Update: {
          completion_date?: string | null
          created_at?: string
          file_url?: string | null
          id?: string
          project_id?: string
          remarks?: string | null
          responsible_person?: string | null
          stage?: string
          start_date?: string | null
          status?: string
          updated_at?: string
        }
        Relationships: []
      }
      payments: {
        Row: {
          amount: number
          created_at: string
          due_date: string | null
          id: string
          invoice_number: string | null
          milestone: string
          paid_date: string | null
          payment_mode: string | null
          payment_type: string
          project_id: string
          status: string
        }
        Insert: {
          amount: number
          created_at?: string
          due_date?: string | null
          id?: string
          invoice_number?: string | null
          milestone: string
          paid_date?: string | null
          payment_mode?: string | null
          payment_type: string
          project_id: string
          status?: string
        }
        Update: {
          amount?: number
          created_at?: string
          due_date?: string | null
          id?: string
          invoice_number?: string | null
          milestone?: string
          paid_date?: string | null
          payment_mode?: string | null
          payment_type?: string
          project_id?: string
          status?: string
        }
        Relationships: []
      }
      project_departments: {
        Row: {
          created_at: string
          department_id: string
          department_type: string | null
          due_date: string | null
          id: string
          manager_email: string | null
          manager_name: string | null
          name: string
          notes: string | null
          progress: number
          project_id: string
          start_date: string | null
          status: string
          updated_at: string
        }
        Insert: {
          created_at?: string
          department_id: string
          department_type?: string | null
          due_date?: string | null
          id?: string
          manager_email?: string | null
          manager_name?: string | null
          name: string
          notes?: string | null
          progress?: number
          project_id: string
          start_date?: string | null
          status?: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          department_id?: string
          department_type?: string | null
          due_date?: string | null
          id?: string
          manager_email?: string | null
          manager_name?: string | null
          name?: string
          notes?: string | null
          progress?: number
          project_id?: string
          start_date?: string | null
          status?: string
          updated_at?: string
        }
        Relationships: []
      }
      project_documents: {
        Row: {
          created_at: string
          file_name: string
          file_size: number | null
          file_type: string | null
          file_url: string
          folder: string
          id: string
          project_id: string
          uploaded_by: string | null
          version: number
        }
        Insert: {
          created_at?: string
          file_name: string
          file_size?: number | null
          file_type?: string | null
          file_url: string
          folder: string
          id?: string
          project_id: string
          uploaded_by?: string | null
          version?: number
        }
        Update: {
          created_at?: string
          file_name?: string
          file_size?: number | null
          file_type?: string | null
          file_url?: string
          folder?: string
          id?: string
          project_id?: string
          uploaded_by?: string | null
          version?: number
        }
        Relationships: []
      }
      project_notes: {
        Row: {
          content: string
          created_at: string
          created_by: string | null
          created_by_email: string | null
          id: string
          note_type: string
          project_id: string
          title: string | null
          updated_at: string
        }
        Insert: {
          content: string
          created_at?: string
          created_by?: string | null
          created_by_email?: string | null
          id?: string
          note_type: string
          project_id: string
          title?: string | null
          updated_at?: string
        }
        Update: {
          content?: string
          created_at?: string
          created_by?: string | null
          created_by_email?: string | null
          id?: string
          note_type?: string
          project_id?: string
          title?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      project_stages: {
        Row: {
          completion_date: string | null
          created_at: string
          id: string
          project_id: string
          remarks: string | null
          stage_name: string
          stage_order: number
          start_date: string | null
          status: string
        }
        Insert: {
          completion_date?: string | null
          created_at?: string
          id?: string
          project_id: string
          remarks?: string | null
          stage_name: string
          stage_order: number
          start_date?: string | null
          status?: string
        }
        Update: {
          completion_date?: string | null
          created_at?: string
          id?: string
          project_id?: string
          remarks?: string | null
          stage_name?: string
          stage_order?: number
          start_date?: string | null
          status?: string
        }
        Relationships: []
      }
      project_tasks: {
        Row: {
          assigned_at: string | null
          assigned_by: string | null
          assigned_by_email: string | null
          assigned_to: string | null
          assigned_to_email: string | null
          assigned_to_name: string | null
          completion_date: string | null
          created_at: string
          department: string | null
          department_id: string | null
          description: string | null
          due_date: string | null
          employee_remarks: string | null
          id: string
          priority: string
          project_id: string
          stage_id: string | null
          start_date: string | null
          status: string
          task_name: string
          updated_at: string | null
        }
        Insert: {
          assigned_at?: string | null
          assigned_by?: string | null
          assigned_by_email?: string | null
          assigned_to?: string | null
          assigned_to_email?: string | null
          assigned_to_name?: string | null
          completion_date?: string | null
          created_at?: string
          department?: string | null
          department_id?: string | null
          description?: string | null
          due_date?: string | null
          employee_remarks?: string | null
          id?: string
          priority?: string
          project_id: string
          stage_id?: string | null
          start_date?: string | null
          status?: string
          task_name: string
          updated_at?: string | null
        }
        Update: {
          assigned_at?: string | null
          assigned_by?: string | null
          assigned_by_email?: string | null
          assigned_to?: string | null
          assigned_to_email?: string | null
          assigned_to_name?: string | null
          completion_date?: string | null
          created_at?: string
          department?: string | null
          department_id?: string | null
          description?: string | null
          due_date?: string | null
          employee_remarks?: string | null
          id?: string
          priority?: string
          project_id?: string
          stage_id?: string | null
          start_date?: string | null
          status?: string
          task_name?: string
          updated_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "project_tasks_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
      }
      projects: {
        Row: {
          brand_name: string | null
          client_address: string | null
          client_email: string | null
          client_phone: string | null
          completion_percentage: number
          created_at: string
          current_stage: string
          expected_launch_date: string | null
          id: string
          image_url: string | null
          lead_id: string | null
          name: string
          priority: string
          product_category: string | null
          product_category_note: string | null
          products_to_launch: number | null
          project_id: string
          project_manager: string | null
          project_type: string | null
          project_value: number | null
          start_date: string | null
          status: string
          updated_at: string
        }
        Insert: {
          brand_name?: string | null
          client_address?: string | null
          client_email?: string | null
          client_phone?: string | null
          completion_percentage?: number
          created_at?: string
          current_stage?: string
          expected_launch_date?: string | null
          id?: string
          image_url?: string | null
          lead_id?: string | null
          name: string
          priority?: string
          product_category?: string | null
          product_category_note?: string | null
          products_to_launch?: number | null
          project_id: string
          project_manager?: string | null
          project_type?: string | null
          project_value?: number | null
          start_date?: string | null
          status?: string
          updated_at?: string
        }
        Update: {
          brand_name?: string | null
          client_address?: string | null
          client_email?: string | null
          client_phone?: string | null
          completion_percentage?: number
          created_at?: string
          current_stage?: string
          expected_launch_date?: string | null
          id?: string
          image_url?: string | null
          lead_id?: string | null
          name?: string
          priority?: string
          product_category?: string | null
          product_category_note?: string | null
          products_to_launch?: number | null
          project_id?: string
          project_manager?: string | null
          project_type?: string | null
          project_value?: number | null
          start_date?: string | null
          status?: string
          updated_at?: string
        }
        Relationships: []
      }
      task_assignments: {
        Row: {
          assigned_by_email: string | null
          assignee_email: string
          created_at: string
          id: string
          notification_sent: boolean
          notified_at: string | null
          status: string
          task_id: string
        }
        Insert: {
          assigned_by_email?: string | null
          assignee_email: string
          created_at?: string
          id?: string
          notification_sent?: boolean
          notified_at?: string | null
          status?: string
          task_id: string
        }
        Update: {
          assigned_by_email?: string | null
          assignee_email?: string
          created_at?: string
          id?: string
          notification_sent?: boolean
          notified_at?: string | null
          status?: string
          task_id?: string
        }
        Relationships: []
      }
      task_comments: {
        Row: {
          comment: string
          created_at: string
          created_by_email: string | null
          id: string
          task_id: string
        }
        Insert: {
          comment: string
          created_at?: string
          created_by_email?: string | null
          id?: string
          task_id: string
        }
        Update: {
          comment?: string
          created_at?: string
          created_by_email?: string | null
          id?: string
          task_id?: string
        }
        Relationships: []
      }
      task_history: {
        Row: {
          action_type: string
          changed_by_email: string | null
          created_at: string
          id: string
          message: string | null
          new_value: string | null
          old_value: string | null
          task_id: string
        }
        Insert: {
          action_type: string
          changed_by_email?: string | null
          created_at?: string
          id?: string
          message?: string | null
          new_value?: string | null
          old_value?: string | null
          task_id: string
        }
        Update: {
          action_type?: string
          changed_by_email?: string | null
          created_at?: string
          id?: string
          message?: string | null
          new_value?: string | null
          old_value?: string | null
          task_id?: string
        }
        Relationships: []
      }
      task_remarks: {
        Row: {
          created_at: string
          created_by_email: string | null
          created_by_name: string | null
          id: string
          remark: string
          task_id: string
        }
        Insert: {
          created_at?: string
          created_by_email?: string | null
          created_by_name?: string | null
          id?: string
          remark: string
          task_id: string
        }
        Update: {
          created_at?: string
          created_by_email?: string | null
          created_by_name?: string | null
          id?: string
          remark?: string
          task_id?: string
        }
        Relationships: []
      }
      task_subtasks: {
        Row: {
          assigned_to_email: string | null
          assigned_to_name: string | null
          created_at: string
          id: string
          note: string | null
          status: string
          tag: string | null
          task_id: string
          title: string
          updated_at: string | null
        }
        Insert: {
          assigned_to_email?: string | null
          assigned_to_name?: string | null
          created_at?: string
          id?: string
          note?: string | null
          status?: string
          tag?: string | null
          task_id: string
          title: string
          updated_at?: string | null
        }
        Update: {
          assigned_to_email?: string | null
          assigned_to_name?: string | null
          created_at?: string
          id?: string
          note?: string | null
          status?: string
          tag?: string | null
          task_id?: string
          title?: string
          updated_at?: string | null
        }
        Relationships: []
      }
      tasks: {
        Row: {
          assigned_to: string | null
          created_at: string
          due_date: string | null
          id: string
          project_id: string
          status: string
          task_name: string
        }
        Insert: {
          assigned_to?: string | null
          created_at?: string
          due_date?: string | null
          id?: string
          project_id: string
          status?: string
          task_name: string
        }
        Update: {
          assigned_to?: string | null
          created_at?: string
          due_date?: string | null
          id?: string
          project_id?: string
          status?: string
          task_name?: string
        }
        Relationships: [
          {
            foreignKeyName: "tasks_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      employee_lead_directory: {
        Row: Database["public"]["Views"]["employee_directory"]["Row"] & { assigned_leads: number }
        Relationships: []
      }
      employee_directory: {
        Row: Database["public"]["Tables"]["profiles"]["Row"] & { primary_role: string; search_text: string }
        Relationships: []
      }
    }
    Functions: {
      employee_assigned_lead_totals: {
        Args: Record<PropertyKey, never>
        Returns: Record<string, number>
      }
      crm_dashboard_summary: {
        Args: Record<PropertyKey, never>
        Returns: {
          total_leads: number; assigned_leads: number; active_leads: number; no_go_leads: number; done_leads: number
          open_deals: number; pipeline: number; won_revenue: number; total_tasks: number; completed_tasks: number
          by_employee: Record<string, { total: number; completed: number }>
        }
      }
      employee_followup_counts: {
        Args: { _day: string }
        Returns: { employee_id: string; total: number }[]
      }
      decide_lead_assignment: {
        Args: { _recipient: string; _ids: string[]; _day: string; _expected: number; _action: string }
        Returns: number
      }
      finish_followup_call: {
        Args: { _lead_id: string; _expected_date: string; _outcome: string; _note: string; _next_date: string | null }
        Returns: undefined
      }
      has_role: {
        Args: {
          _role: Database["public"]["Enums"]["app_role"]
          _user_id: string
        }
        Returns: boolean
      }
      delete_employee: {
        Args: { _user_id: string }
        Returns: undefined
      }
      update_employee: {
        Args: { _user_id: string; _profile: Json; _role?: Database["public"]["Enums"]["app_role"] }
        Returns: undefined
      }
      set_user_primary_role: {
        Args: {
          _role: Database["public"]["Enums"]["app_role"]
          _user_id: string
        }
        Returns: undefined
      }
    }
    Enums: {
      activity_type: "call" | "email" | "meeting" | "task" | "note"
      app_role: "admin" | "user" | "owner" | "hr_manager" | "tl" | "employee" | "telecaller"
      deal_stage:
        | "prospecting"
        | "proposal"
        | "negotiation"
        | "closed_won"
        | "closed_lost"
      lead_status: "new" | "contacted" | "answered" | "not_answered" | "qualified" | "converted" | "lost"
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {
      activity_type: ["call", "email", "meeting", "task", "note"],
      app_role: ["admin", "user", "owner", "hr_manager", "tl", "employee", "telecaller"],
      deal_stage: [
        "prospecting",
        "proposal",
        "negotiation",
        "closed_won",
        "closed_lost",
      ],
      lead_status: ["new", "contacted", "answered", "not_answered", "qualified", "converted", "lost"],
    },
  },
} as const
