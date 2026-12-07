/* Generated from the live Supabase schema (project keenvgpzotmaegmxafcc). Do not edit by hand. */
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
    PostgrestVersion: "17.1"
  }
  public: {
    Tables: {
      activities: {
        Row: {
          actual_end: string | null
          actual_start: string | null
          baseline_end: string
          baseline_start: string
          created_at: string
          created_by: string | null
          engineer_id: string | null
          id: string
          name: string
          phase_id: string
          planned_end: string
          planned_start: string
          predecessor_id: string | null
          progress: number
          project_id: string
          sort_order: number
          status: Database["public"]["Enums"]["activity_status"]
          trade: Database["public"]["Enums"]["trade"]
          updated_at: string
          vendor_id: string | null
        }
        Insert: {
          actual_end?: string | null
          actual_start?: string | null
          baseline_end: string
          baseline_start: string
          created_at?: string
          created_by?: string | null
          engineer_id?: string | null
          id?: string
          name: string
          phase_id: string
          planned_end: string
          planned_start: string
          predecessor_id?: string | null
          progress?: number
          project_id: string
          sort_order?: number
          status?: Database["public"]["Enums"]["activity_status"]
          trade?: Database["public"]["Enums"]["trade"]
          updated_at?: string
          vendor_id?: string | null
        }
        Update: {
          actual_end?: string | null
          actual_start?: string | null
          baseline_end?: string
          baseline_start?: string
          created_at?: string
          created_by?: string | null
          engineer_id?: string | null
          id?: string
          name?: string
          phase_id?: string
          planned_end?: string
          planned_start?: string
          predecessor_id?: string | null
          progress?: number
          project_id?: string
          sort_order?: number
          status?: Database["public"]["Enums"]["activity_status"]
          trade?: Database["public"]["Enums"]["trade"]
          updated_at?: string
          vendor_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "activities_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "activities_engineer_id_fkey"
            columns: ["engineer_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "activities_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "activities_project_id_phase_id_fkey"
            columns: ["project_id", "phase_id"]
            isOneToOne: false
            referencedRelation: "phases"
            referencedColumns: ["project_id", "id"]
          },
          {
            foreignKeyName: "activities_project_id_predecessor_id_fkey"
            columns: ["project_id", "predecessor_id"]
            isOneToOne: false
            referencedRelation: "activities"
            referencedColumns: ["project_id", "id"]
          },
          {
            foreignKeyName: "activities_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "vendors"
            referencedColumns: ["id"]
          },
        ]
      }
      activity_remarks: {
        Row: {
          activity_id: string
          body: string
          created_at: string
          created_by: string
          id: string
          kind: Database["public"]["Enums"]["remark_kind"]
          project_id: string
        }
        Insert: {
          activity_id: string
          body: string
          created_at?: string
          created_by?: string
          id?: string
          kind?: Database["public"]["Enums"]["remark_kind"]
          project_id: string
        }
        Update: {
          activity_id?: string
          body?: string
          created_at?: string
          created_by?: string
          id?: string
          kind?: Database["public"]["Enums"]["remark_kind"]
          project_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "activity_remarks_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "activity_remarks_project_id_activity_id_fkey"
            columns: ["project_id", "activity_id"]
            isOneToOne: false
            referencedRelation: "activities"
            referencedColumns: ["project_id", "id"]
          },
        ]
      }
      attachments: {
        Row: {
          caption: string | null
          created_at: string
          entity_id: string
          entity_type: string
          file_name: string | null
          id: string
          kind: Database["public"]["Enums"]["media_kind"]
          mime_type: string | null
          project_id: string
          size_bytes: number | null
          storage_path: string
          taken_at: string | null
          uploaded_by: string
        }
        Insert: {
          caption?: string | null
          created_at?: string
          entity_id: string
          entity_type: string
          file_name?: string | null
          id?: string
          kind?: Database["public"]["Enums"]["media_kind"]
          mime_type?: string | null
          project_id: string
          size_bytes?: number | null
          storage_path: string
          taken_at?: string | null
          uploaded_by?: string
        }
        Update: {
          caption?: string | null
          created_at?: string
          entity_id?: string
          entity_type?: string
          file_name?: string | null
          id?: string
          kind?: Database["public"]["Enums"]["media_kind"]
          mime_type?: string | null
          project_id?: string
          size_bytes?: number | null
          storage_path?: string
          taken_at?: string | null
          uploaded_by?: string
        }
        Relationships: [
          {
            foreignKeyName: "attachments_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "attachments_uploaded_by_fkey"
            columns: ["uploaded_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      audit_log: {
        Row: {
          action: string
          actor_id: string | null
          at: string
          changed_fields: string[] | null
          id: number
          new_data: Json | null
          old_data: Json | null
          project_id: string | null
          row_id: string
          table_name: string
        }
        Insert: {
          action: string
          actor_id?: string | null
          at?: string
          changed_fields?: string[] | null
          id?: never
          new_data?: Json | null
          old_data?: Json | null
          project_id?: string | null
          row_id: string
          table_name: string
        }
        Update: {
          action?: string
          actor_id?: string | null
          at?: string
          changed_fields?: string[] | null
          id?: never
          new_data?: Json | null
          old_data?: Json | null
          project_id?: string | null
          row_id?: string
          table_name?: string
        }
        Relationships: []
      }
      boq_items: {
        Row: {
          activity_id: string | null
          actual_qty: number
          baseline_amount_paise: number | null
          baseline_qty: number
          baseline_rate_paise: number
          code: string
          created_at: string
          current_amount_paise: number | null
          current_qty: number
          current_rate_paise: number
          description: string
          id: string
          phase_id: string | null
          project_id: string
          sort_order: number
          trade: Database["public"]["Enums"]["trade"]
          unit: string
          updated_at: string
        }
        Insert: {
          activity_id?: string | null
          actual_qty?: number
          baseline_amount_paise?: number | null
          baseline_qty?: number
          baseline_rate_paise?: number
          code: string
          created_at?: string
          current_amount_paise?: number | null
          current_qty?: number
          current_rate_paise?: number
          description: string
          id?: string
          phase_id?: string | null
          project_id: string
          sort_order?: number
          trade: Database["public"]["Enums"]["trade"]
          unit: string
          updated_at?: string
        }
        Update: {
          activity_id?: string | null
          actual_qty?: number
          baseline_amount_paise?: number | null
          baseline_qty?: number
          baseline_rate_paise?: number
          code?: string
          created_at?: string
          current_amount_paise?: number | null
          current_qty?: number
          current_rate_paise?: number
          description?: string
          id?: string
          phase_id?: string | null
          project_id?: string
          sort_order?: number
          trade?: Database["public"]["Enums"]["trade"]
          unit?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "boq_items_project_id_activity_id_fkey"
            columns: ["project_id", "activity_id"]
            isOneToOne: false
            referencedRelation: "activities"
            referencedColumns: ["project_id", "id"]
          },
          {
            foreignKeyName: "boq_items_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "boq_items_project_id_phase_id_fkey"
            columns: ["project_id", "phase_id"]
            isOneToOne: false
            referencedRelation: "phases"
            referencedColumns: ["project_id", "id"]
          },
        ]
      }
      change_order_boq_lines: {
        Row: {
          boq_item_id: string | null
          change_order_id: string
          description: string
          id: string
          project_id: string
          qty_delta: number
          rate_paise: number
        }
        Insert: {
          boq_item_id?: string | null
          change_order_id: string
          description: string
          id?: string
          project_id: string
          qty_delta: number
          rate_paise: number
        }
        Update: {
          boq_item_id?: string | null
          change_order_id?: string
          description?: string
          id?: string
          project_id?: string
          qty_delta?: number
          rate_paise?: number
        }
        Relationships: [
          {
            foreignKeyName: "change_order_boq_lines_project_id_boq_item_id_fkey"
            columns: ["project_id", "boq_item_id"]
            isOneToOne: false
            referencedRelation: "boq_actuals"
            referencedColumns: ["project_id", "boq_item_id"]
          },
          {
            foreignKeyName: "change_order_boq_lines_project_id_boq_item_id_fkey"
            columns: ["project_id", "boq_item_id"]
            isOneToOne: false
            referencedRelation: "boq_items"
            referencedColumns: ["project_id", "id"]
          },
          {
            foreignKeyName: "change_order_boq_lines_project_id_change_order_id_fkey"
            columns: ["project_id", "change_order_id"]
            isOneToOne: false
            referencedRelation: "change_orders"
            referencedColumns: ["project_id", "id"]
          },
        ]
      }
      change_order_schedule_lines: {
        Row: {
          activity_id: string
          change_order_id: string
          end_shift_days: number
          project_id: string
          start_shift_days: number
        }
        Insert: {
          activity_id: string
          change_order_id: string
          end_shift_days?: number
          project_id: string
          start_shift_days?: number
        }
        Update: {
          activity_id?: string
          change_order_id?: string
          end_shift_days?: number
          project_id?: string
          start_shift_days?: number
        }
        Relationships: [
          {
            foreignKeyName: "change_order_schedule_lines_project_id_activity_id_fkey"
            columns: ["project_id", "activity_id"]
            isOneToOne: false
            referencedRelation: "activities"
            referencedColumns: ["project_id", "id"]
          },
          {
            foreignKeyName: "change_order_schedule_lines_project_id_change_order_id_fkey"
            columns: ["project_id", "change_order_id"]
            isOneToOne: false
            referencedRelation: "change_orders"
            referencedColumns: ["project_id", "id"]
          },
        ]
      }
      change_orders: {
        Row: {
          activity_id: string | null
          cost_impact_paise: number
          created_at: string
          decided_at: string | null
          decided_by: string | null
          decision_note: string | null
          description: string | null
          id: string
          implemented_at: string | null
          kind: Database["public"]["Enums"]["co_kind"]
          number: string
          phase_id: string | null
          project_id: string
          reason: string
          requested_by: string
          schedule_impact_days: number
          status: Database["public"]["Enums"]["co_status"]
          submitted_at: string | null
          title: string
          updated_at: string
          vendor_id: string | null
        }
        Insert: {
          activity_id?: string | null
          cost_impact_paise?: number
          created_at?: string
          decided_at?: string | null
          decided_by?: string | null
          decision_note?: string | null
          description?: string | null
          id?: string
          implemented_at?: string | null
          kind: Database["public"]["Enums"]["co_kind"]
          number: string
          phase_id?: string | null
          project_id: string
          reason: string
          requested_by?: string
          schedule_impact_days?: number
          status?: Database["public"]["Enums"]["co_status"]
          submitted_at?: string | null
          title: string
          updated_at?: string
          vendor_id?: string | null
        }
        Update: {
          activity_id?: string | null
          cost_impact_paise?: number
          created_at?: string
          decided_at?: string | null
          decided_by?: string | null
          decision_note?: string | null
          description?: string | null
          id?: string
          implemented_at?: string | null
          kind?: Database["public"]["Enums"]["co_kind"]
          number?: string
          phase_id?: string | null
          project_id?: string
          reason?: string
          requested_by?: string
          schedule_impact_days?: number
          status?: Database["public"]["Enums"]["co_status"]
          submitted_at?: string | null
          title?: string
          updated_at?: string
          vendor_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "change_orders_decided_by_fkey"
            columns: ["decided_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "change_orders_project_id_activity_id_fkey"
            columns: ["project_id", "activity_id"]
            isOneToOne: false
            referencedRelation: "activities"
            referencedColumns: ["project_id", "id"]
          },
          {
            foreignKeyName: "change_orders_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "change_orders_project_id_phase_id_fkey"
            columns: ["project_id", "phase_id"]
            isOneToOne: false
            referencedRelation: "phases"
            referencedColumns: ["project_id", "id"]
          },
          {
            foreignKeyName: "change_orders_requested_by_fkey"
            columns: ["requested_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "change_orders_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "vendors"
            referencedColumns: ["id"]
          },
        ]
      }
      diary_labour: {
        Row: {
          diary_id: string
          headcount: number
          id: string
          project_id: string
          trade: Database["public"]["Enums"]["trade"]
          vendor_id: string | null
        }
        Insert: {
          diary_id: string
          headcount: number
          id?: string
          project_id: string
          trade: Database["public"]["Enums"]["trade"]
          vendor_id?: string | null
        }
        Update: {
          diary_id?: string
          headcount?: number
          id?: string
          project_id?: string
          trade?: Database["public"]["Enums"]["trade"]
          vendor_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "diary_labour_project_id_diary_id_fkey"
            columns: ["project_id", "diary_id"]
            isOneToOne: false
            referencedRelation: "site_diary_entries"
            referencedColumns: ["project_id", "id"]
          },
          {
            foreignKeyName: "diary_labour_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "vendors"
            referencedColumns: ["id"]
          },
        ]
      }
      dlp_terms: {
        Row: {
          created_at: string
          dlp_end: string
          dlp_start: string
          id: string
          project_id: string
          release_requires_closure: boolean
          retention_paise: number
          retention_released_on: string | null
          trade: Database["public"]["Enums"]["trade"]
          updated_at: string
          vendor_id: string
          work_order_id: string | null
        }
        Insert: {
          created_at?: string
          dlp_end: string
          dlp_start: string
          id?: string
          project_id: string
          release_requires_closure?: boolean
          retention_paise?: number
          retention_released_on?: string | null
          trade: Database["public"]["Enums"]["trade"]
          updated_at?: string
          vendor_id: string
          work_order_id?: string | null
        }
        Update: {
          created_at?: string
          dlp_end?: string
          dlp_start?: string
          id?: string
          project_id?: string
          release_requires_closure?: boolean
          retention_paise?: number
          retention_released_on?: string | null
          trade?: Database["public"]["Enums"]["trade"]
          updated_at?: string
          vendor_id?: string
          work_order_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "dlp_terms_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "dlp_terms_project_id_work_order_id_fkey"
            columns: ["project_id", "work_order_id"]
            isOneToOne: false
            referencedRelation: "work_orders"
            referencedColumns: ["project_id", "id"]
          },
          {
            foreignKeyName: "dlp_terms_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "vendors"
            referencedColumns: ["id"]
          },
        ]
      }
      document_versions: {
        Row: {
          document_id: string
          file_name: string
          id: string
          mime_type: string | null
          notes: string | null
          project_id: string
          size_bytes: number | null
          storage_path: string
          uploaded_at: string
          uploaded_by: string
          version: number
        }
        Insert: {
          document_id: string
          file_name: string
          id?: string
          mime_type?: string | null
          notes?: string | null
          project_id: string
          size_bytes?: number | null
          storage_path: string
          uploaded_at?: string
          uploaded_by?: string
          version?: number
        }
        Update: {
          document_id?: string
          file_name?: string
          id?: string
          mime_type?: string | null
          notes?: string | null
          project_id?: string
          size_bytes?: number | null
          storage_path?: string
          uploaded_at?: string
          uploaded_by?: string
          version?: number
        }
        Relationships: [
          {
            foreignKeyName: "document_versions_project_id_document_id_fkey"
            columns: ["project_id", "document_id"]
            isOneToOne: false
            referencedRelation: "documents"
            referencedColumns: ["project_id", "id"]
          },
          {
            foreignKeyName: "document_versions_uploaded_by_fkey"
            columns: ["uploaded_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      documents: {
        Row: {
          category: Database["public"]["Enums"]["doc_category"]
          created_at: string
          created_by: string | null
          current_version: number
          description: string | null
          id: string
          project_id: string
          search: unknown
          tags: string[]
          title: string
          updated_at: string
          vendor_id: string | null
        }
        Insert: {
          category: Database["public"]["Enums"]["doc_category"]
          created_at?: string
          created_by?: string | null
          current_version?: number
          description?: string | null
          id?: string
          project_id: string
          search?: unknown
          tags?: string[]
          title: string
          updated_at?: string
          vendor_id?: string | null
        }
        Update: {
          category?: Database["public"]["Enums"]["doc_category"]
          created_at?: string
          created_by?: string | null
          current_version?: number
          description?: string | null
          id?: string
          project_id?: string
          search?: unknown
          tags?: string[]
          title?: string
          updated_at?: string
          vendor_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "documents_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "documents_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "documents_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "vendors"
            referencedColumns: ["id"]
          },
        ]
      }
      equipment: {
        Row: {
          boq_item_id: string | null
          created_at: string
          equipment_type: string
          id: string
          is_active: boolean
          maintenance_due: string | null
          name: string
          ownership: Database["public"]["Enums"]["ownership"]
          phase_id: string | null
          project_id: string
          rate_paise: number | null
          rate_unit: Database["public"]["Enums"]["rate_unit"] | null
          rental_end: string | null
          rental_start: string | null
          supplier_vendor_id: string | null
          updated_at: string
        }
        Insert: {
          boq_item_id?: string | null
          created_at?: string
          equipment_type: string
          id?: string
          is_active?: boolean
          maintenance_due?: string | null
          name: string
          ownership: Database["public"]["Enums"]["ownership"]
          phase_id?: string | null
          project_id: string
          rate_paise?: number | null
          rate_unit?: Database["public"]["Enums"]["rate_unit"] | null
          rental_end?: string | null
          rental_start?: string | null
          supplier_vendor_id?: string | null
          updated_at?: string
        }
        Update: {
          boq_item_id?: string | null
          created_at?: string
          equipment_type?: string
          id?: string
          is_active?: boolean
          maintenance_due?: string | null
          name?: string
          ownership?: Database["public"]["Enums"]["ownership"]
          phase_id?: string | null
          project_id?: string
          rate_paise?: number | null
          rate_unit?: Database["public"]["Enums"]["rate_unit"] | null
          rental_end?: string | null
          rental_start?: string | null
          supplier_vendor_id?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "equipment_project_id_boq_item_id_fkey"
            columns: ["project_id", "boq_item_id"]
            isOneToOne: false
            referencedRelation: "boq_actuals"
            referencedColumns: ["project_id", "boq_item_id"]
          },
          {
            foreignKeyName: "equipment_project_id_boq_item_id_fkey"
            columns: ["project_id", "boq_item_id"]
            isOneToOne: false
            referencedRelation: "boq_items"
            referencedColumns: ["project_id", "id"]
          },
          {
            foreignKeyName: "equipment_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "equipment_project_id_phase_id_fkey"
            columns: ["project_id", "phase_id"]
            isOneToOne: false
            referencedRelation: "phases"
            referencedColumns: ["project_id", "id"]
          },
          {
            foreignKeyName: "equipment_supplier_vendor_id_fkey"
            columns: ["supplier_vendor_id"]
            isOneToOne: false
            referencedRelation: "vendors"
            referencedColumns: ["id"]
          },
        ]
      }
      equipment_usage: {
        Row: {
          activity_id: string | null
          created_at: string
          equipment_id: string
          hours_used: number
          id: string
          idle_hours: number
          idle_note: string | null
          idle_reason: Database["public"]["Enums"]["idle_reason"] | null
          logged_by: string
          project_id: string
          usage_date: string
        }
        Insert: {
          activity_id?: string | null
          created_at?: string
          equipment_id: string
          hours_used?: number
          id?: string
          idle_hours?: number
          idle_note?: string | null
          idle_reason?: Database["public"]["Enums"]["idle_reason"] | null
          logged_by?: string
          project_id: string
          usage_date: string
        }
        Update: {
          activity_id?: string | null
          created_at?: string
          equipment_id?: string
          hours_used?: number
          id?: string
          idle_hours?: number
          idle_note?: string | null
          idle_reason?: Database["public"]["Enums"]["idle_reason"] | null
          logged_by?: string
          project_id?: string
          usage_date?: string
        }
        Relationships: [
          {
            foreignKeyName: "equipment_usage_logged_by_fkey"
            columns: ["logged_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "equipment_usage_project_id_activity_id_fkey"
            columns: ["project_id", "activity_id"]
            isOneToOne: false
            referencedRelation: "activities"
            referencedColumns: ["project_id", "id"]
          },
          {
            foreignKeyName: "equipment_usage_project_id_equipment_id_fkey"
            columns: ["project_id", "equipment_id"]
            isOneToOne: false
            referencedRelation: "equipment"
            referencedColumns: ["project_id", "id"]
          },
        ]
      }
      invoices: {
        Row: {
          amount_paise: number
          boq_item_id: string | null
          decided_at: string | null
          decided_by: string | null
          decision_note: string | null
          description: string | null
          id: string
          invoice_date: string
          invoice_number: string
          project_id: string
          status: Database["public"]["Enums"]["invoice_status"]
          submitted_at: string
          submitted_by: string
          tax_paise: number
          updated_at: string
          vendor_id: string
          work_order_id: string | null
        }
        Insert: {
          amount_paise: number
          boq_item_id?: string | null
          decided_at?: string | null
          decided_by?: string | null
          decision_note?: string | null
          description?: string | null
          id?: string
          invoice_date: string
          invoice_number: string
          project_id: string
          status?: Database["public"]["Enums"]["invoice_status"]
          submitted_at?: string
          submitted_by?: string
          tax_paise?: number
          updated_at?: string
          vendor_id: string
          work_order_id?: string | null
        }
        Update: {
          amount_paise?: number
          boq_item_id?: string | null
          decided_at?: string | null
          decided_by?: string | null
          decision_note?: string | null
          description?: string | null
          id?: string
          invoice_date?: string
          invoice_number?: string
          project_id?: string
          status?: Database["public"]["Enums"]["invoice_status"]
          submitted_at?: string
          submitted_by?: string
          tax_paise?: number
          updated_at?: string
          vendor_id?: string
          work_order_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "invoices_decided_by_fkey"
            columns: ["decided_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "invoices_project_id_boq_item_id_fkey"
            columns: ["project_id", "boq_item_id"]
            isOneToOne: false
            referencedRelation: "boq_actuals"
            referencedColumns: ["project_id", "boq_item_id"]
          },
          {
            foreignKeyName: "invoices_project_id_boq_item_id_fkey"
            columns: ["project_id", "boq_item_id"]
            isOneToOne: false
            referencedRelation: "boq_items"
            referencedColumns: ["project_id", "id"]
          },
          {
            foreignKeyName: "invoices_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "invoices_project_id_work_order_id_fkey"
            columns: ["project_id", "work_order_id"]
            isOneToOne: false
            referencedRelation: "work_orders"
            referencedColumns: ["project_id", "id"]
          },
          {
            foreignKeyName: "invoices_submitted_by_fkey"
            columns: ["submitted_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "invoices_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "vendors"
            referencedColumns: ["id"]
          },
        ]
      }
      material_indents: {
        Row: {
          activity_id: string
          decided_at: string | null
          decided_by: string | null
          decision_note: string | null
          id: string
          material_id: string
          note: string | null
          project_id: string
          qty: number
          requested_at: string
          requested_by: string
          required_by: string
          status: Database["public"]["Enums"]["indent_status"]
          updated_at: string
        }
        Insert: {
          activity_id: string
          decided_at?: string | null
          decided_by?: string | null
          decision_note?: string | null
          id?: string
          material_id: string
          note?: string | null
          project_id: string
          qty: number
          requested_at?: string
          requested_by?: string
          required_by: string
          status?: Database["public"]["Enums"]["indent_status"]
          updated_at?: string
        }
        Update: {
          activity_id?: string
          decided_at?: string | null
          decided_by?: string | null
          decision_note?: string | null
          id?: string
          material_id?: string
          note?: string | null
          project_id?: string
          qty?: number
          requested_at?: string
          requested_by?: string
          required_by?: string
          status?: Database["public"]["Enums"]["indent_status"]
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "material_indents_decided_by_fkey"
            columns: ["decided_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "material_indents_material_id_fkey"
            columns: ["material_id"]
            isOneToOne: false
            referencedRelation: "materials"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "material_indents_project_id_activity_id_fkey"
            columns: ["project_id", "activity_id"]
            isOneToOne: false
            referencedRelation: "activities"
            referencedColumns: ["project_id", "id"]
          },
          {
            foreignKeyName: "material_indents_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "material_indents_requested_by_fkey"
            columns: ["requested_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      material_movements: {
        Row: {
          activity_id: string | null
          challan_number: string | null
          created_at: string
          id: string
          indent_id: string | null
          material_id: string
          movement_date: string
          note: string | null
          project_id: string
          qty: number
          recorded_by: string
          supplier: string | null
          type: Database["public"]["Enums"]["movement_type"]
          unit_cost_paise: number | null
        }
        Insert: {
          activity_id?: string | null
          challan_number?: string | null
          created_at?: string
          id?: string
          indent_id?: string | null
          material_id: string
          movement_date?: string
          note?: string | null
          project_id: string
          qty: number
          recorded_by?: string
          supplier?: string | null
          type: Database["public"]["Enums"]["movement_type"]
          unit_cost_paise?: number | null
        }
        Update: {
          activity_id?: string | null
          challan_number?: string | null
          created_at?: string
          id?: string
          indent_id?: string | null
          material_id?: string
          movement_date?: string
          note?: string | null
          project_id?: string
          qty?: number
          recorded_by?: string
          supplier?: string | null
          type?: Database["public"]["Enums"]["movement_type"]
          unit_cost_paise?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "material_movements_material_id_fkey"
            columns: ["material_id"]
            isOneToOne: false
            referencedRelation: "materials"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "material_movements_project_id_activity_id_fkey"
            columns: ["project_id", "activity_id"]
            isOneToOne: false
            referencedRelation: "activities"
            referencedColumns: ["project_id", "id"]
          },
          {
            foreignKeyName: "material_movements_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "material_movements_project_id_indent_id_fkey"
            columns: ["project_id", "indent_id"]
            isOneToOne: false
            referencedRelation: "material_indents"
            referencedColumns: ["project_id", "id"]
          },
          {
            foreignKeyName: "material_movements_recorded_by_fkey"
            columns: ["recorded_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      materials: {
        Row: {
          category: string
          created_at: string
          id: string
          is_active: boolean
          name: string
          unit: string
          updated_at: string
        }
        Insert: {
          category: string
          created_at?: string
          id?: string
          is_active?: boolean
          name: string
          unit: string
          updated_at?: string
        }
        Update: {
          category?: string
          created_at?: string
          id?: string
          is_active?: boolean
          name?: string
          unit?: string
          updated_at?: string
        }
        Relationships: []
      }
      notification_recipients: {
        Row: {
          email: boolean
          kind: Database["public"]["Enums"]["notification_kind"]
          project_id: string
          push: boolean
          user_id: string
        }
        Insert: {
          email?: boolean
          kind: Database["public"]["Enums"]["notification_kind"]
          project_id: string
          push?: boolean
          user_id: string
        }
        Update: {
          email?: boolean
          kind?: Database["public"]["Enums"]["notification_kind"]
          project_id?: string
          push?: boolean
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "notification_recipients_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notification_recipients_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      notifications: {
        Row: {
          body: string | null
          created_at: string
          dedupe_key: string | null
          entity_id: string | null
          entity_type: string | null
          id: string
          kind: Database["public"]["Enums"]["notification_kind"]
          project_id: string | null
          read_at: string | null
          title: string
          user_id: string
        }
        Insert: {
          body?: string | null
          created_at?: string
          dedupe_key?: string | null
          entity_id?: string | null
          entity_type?: string | null
          id?: string
          kind: Database["public"]["Enums"]["notification_kind"]
          project_id?: string | null
          read_at?: string | null
          title: string
          user_id: string
        }
        Update: {
          body?: string | null
          created_at?: string
          dedupe_key?: string | null
          entity_id?: string | null
          entity_type?: string | null
          id?: string
          kind?: Database["public"]["Enums"]["notification_kind"]
          project_id?: string | null
          read_at?: string | null
          title?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "notifications_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notifications_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      payment_milestones: {
        Row: {
          amount_paise: number
          approved_at: string | null
          approved_by: string | null
          created_at: string
          due_at: string | null
          id: string
          label: string
          off_trigger_reason: string | null
          paid_on: string | null
          pct_of_contract: number | null
          project_id: string
          sort_order: number
          status: Database["public"]["Enums"]["milestone_status"]
          trigger_activity_id: string | null
          trigger_phase_id: string | null
          triggered_progress: number | null
          updated_at: string
          work_order_id: string
        }
        Insert: {
          amount_paise: number
          approved_at?: string | null
          approved_by?: string | null
          created_at?: string
          due_at?: string | null
          id?: string
          label: string
          off_trigger_reason?: string | null
          paid_on?: string | null
          pct_of_contract?: number | null
          project_id: string
          sort_order?: number
          status?: Database["public"]["Enums"]["milestone_status"]
          trigger_activity_id?: string | null
          trigger_phase_id?: string | null
          triggered_progress?: number | null
          updated_at?: string
          work_order_id: string
        }
        Update: {
          amount_paise?: number
          approved_at?: string | null
          approved_by?: string | null
          created_at?: string
          due_at?: string | null
          id?: string
          label?: string
          off_trigger_reason?: string | null
          paid_on?: string | null
          pct_of_contract?: number | null
          project_id?: string
          sort_order?: number
          status?: Database["public"]["Enums"]["milestone_status"]
          trigger_activity_id?: string | null
          trigger_phase_id?: string | null
          triggered_progress?: number | null
          updated_at?: string
          work_order_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "payment_milestones_approved_by_fkey"
            columns: ["approved_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payment_milestones_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payment_milestones_project_id_trigger_activity_id_fkey"
            columns: ["project_id", "trigger_activity_id"]
            isOneToOne: false
            referencedRelation: "activities"
            referencedColumns: ["project_id", "id"]
          },
          {
            foreignKeyName: "payment_milestones_project_id_trigger_phase_id_fkey"
            columns: ["project_id", "trigger_phase_id"]
            isOneToOne: false
            referencedRelation: "phases"
            referencedColumns: ["project_id", "id"]
          },
          {
            foreignKeyName: "payment_milestones_project_id_work_order_id_fkey"
            columns: ["project_id", "work_order_id"]
            isOneToOne: false
            referencedRelation: "work_orders"
            referencedColumns: ["project_id", "id"]
          },
        ]
      }
      payments: {
        Row: {
          amount_paise: number
          created_at: string
          id: string
          invoice_id: string | null
          milestone_id: string | null
          mode: string | null
          paid_on: string
          project_id: string
          recorded_by: string
          reference: string | null
          vendor_id: string
        }
        Insert: {
          amount_paise: number
          created_at?: string
          id?: string
          invoice_id?: string | null
          milestone_id?: string | null
          mode?: string | null
          paid_on: string
          project_id: string
          recorded_by?: string
          reference?: string | null
          vendor_id: string
        }
        Update: {
          amount_paise?: number
          created_at?: string
          id?: string
          invoice_id?: string | null
          milestone_id?: string | null
          mode?: string | null
          paid_on?: string
          project_id?: string
          recorded_by?: string
          reference?: string | null
          vendor_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "payments_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payments_project_id_invoice_id_fkey"
            columns: ["project_id", "invoice_id"]
            isOneToOne: false
            referencedRelation: "invoices"
            referencedColumns: ["project_id", "id"]
          },
          {
            foreignKeyName: "payments_project_id_milestone_id_fkey"
            columns: ["project_id", "milestone_id"]
            isOneToOne: false
            referencedRelation: "payment_milestones"
            referencedColumns: ["project_id", "id"]
          },
          {
            foreignKeyName: "payments_recorded_by_fkey"
            columns: ["recorded_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payments_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "vendors"
            referencedColumns: ["id"]
          },
        ]
      }
      permits: {
        Row: {
          applied_on: string | null
          approved_on: string | null
          created_at: string
          document_id: string | null
          id: string
          issuing_authority: string
          notes: string | null
          permit_type: string
          project_id: string
          reference_number: string | null
          reminder_days: number | null
          status: Database["public"]["Enums"]["permit_status"]
          updated_at: string
          valid_until: string | null
        }
        Insert: {
          applied_on?: string | null
          approved_on?: string | null
          created_at?: string
          document_id?: string | null
          id?: string
          issuing_authority: string
          notes?: string | null
          permit_type: string
          project_id: string
          reference_number?: string | null
          reminder_days?: number | null
          status?: Database["public"]["Enums"]["permit_status"]
          updated_at?: string
          valid_until?: string | null
        }
        Update: {
          applied_on?: string | null
          approved_on?: string | null
          created_at?: string
          document_id?: string | null
          id?: string
          issuing_authority?: string
          notes?: string | null
          permit_type?: string
          project_id?: string
          reference_number?: string | null
          reminder_days?: number | null
          status?: Database["public"]["Enums"]["permit_status"]
          updated_at?: string
          valid_until?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "permits_project_id_document_id_fkey"
            columns: ["project_id", "document_id"]
            isOneToOne: false
            referencedRelation: "documents"
            referencedColumns: ["project_id", "id"]
          },
          {
            foreignKeyName: "permits_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
      }
      phases: {
        Row: {
          created_at: string
          id: string
          kind: Database["public"]["Enums"]["phase_kind"]
          name: string
          project_id: string
          sort_order: number
          updated_at: string
        }
        Insert: {
          created_at?: string
          id?: string
          kind?: Database["public"]["Enums"]["phase_kind"]
          name: string
          project_id: string
          sort_order?: number
          updated_at?: string
        }
        Update: {
          created_at?: string
          id?: string
          kind?: Database["public"]["Enums"]["phase_kind"]
          name?: string
          project_id?: string
          sort_order?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "phases_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
      }
      profiles: {
        Row: {
          created_at: string
          email: string | null
          full_name: string
          id: string
          is_active: boolean
          is_platform_admin: boolean
          phone: string | null
          updated_at: string
        }
        Insert: {
          created_at?: string
          email?: string | null
          full_name: string
          id: string
          is_active?: boolean
          is_platform_admin?: boolean
          phone?: string | null
          updated_at?: string
        }
        Update: {
          created_at?: string
          email?: string | null
          full_name?: string
          id?: string
          is_active?: boolean
          is_platform_admin?: boolean
          phone?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      project_materials: {
        Row: {
          material_id: string
          project_id: string
          reorder_level: number
        }
        Insert: {
          material_id: string
          project_id: string
          reorder_level?: number
        }
        Update: {
          material_id?: string
          project_id?: string
          reorder_level?: number
        }
        Relationships: [
          {
            foreignKeyName: "project_materials_material_id_fkey"
            columns: ["material_id"]
            isOneToOne: false
            referencedRelation: "materials"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "project_materials_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
      }
      project_members: {
        Row: {
          added_by: string | null
          created_at: string
          project_id: string
          role: Database["public"]["Enums"]["member_role"]
          user_id: string
          vendor_id: string | null
        }
        Insert: {
          added_by?: string | null
          created_at?: string
          project_id: string
          role: Database["public"]["Enums"]["member_role"]
          user_id: string
          vendor_id?: string | null
        }
        Update: {
          added_by?: string | null
          created_at?: string
          project_id?: string
          role?: Database["public"]["Enums"]["member_role"]
          user_id?: string
          vendor_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "project_members_added_by_fkey"
            columns: ["added_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "project_members_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "project_members_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "project_members_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "vendors"
            referencedColumns: ["id"]
          },
        ]
      }
      project_invites: {
        Row: {
          accepted_at: string | null
          email: string
          email_status: string | null
          id: string
          invited_at: string
          invited_by: string | null
          last_sent_at: string | null
          project_id: string
          role: Database["public"]["Enums"]["member_role"]
          send_count: number
          user_id: string
          vendor_id: string | null
        }
        Insert: {
          accepted_at?: string | null
          email?: string
          email_status?: string | null
          id?: string
          invited_at?: string
          invited_by?: string | null
          last_sent_at?: string | null
          project_id?: string
          role?: Database["public"]["Enums"]["member_role"]
          send_count?: number
          user_id?: string
          vendor_id?: string | null
        }
        Update: {
          accepted_at?: string | null
          email?: string
          email_status?: string | null
          id?: string
          invited_at?: string
          invited_by?: string | null
          last_sent_at?: string | null
          project_id?: string
          role?: Database["public"]["Enums"]["member_role"]
          send_count?: number
          user_id?: string
          vendor_id?: string | null
        }
        Relationships: []
      }
      projects: {
        Row: {
          baseline_end: string
          baseline_start: string
          budget_alert_pct: number
          client_name: string | null
          code: string
          created_at: string
          created_by: string | null
          critical_delay_days: number
          dlp_reminder_days: number
          id: string
          is_archived: boolean
          location: string | null
          main_contractor: string | null
          name: string
          permit_reminder_days: number
          timezone: string
          updated_at: string
        }
        Insert: {
          baseline_end: string
          baseline_start: string
          budget_alert_pct?: number
          client_name?: string | null
          code: string
          created_at?: string
          created_by?: string | null
          critical_delay_days?: number
          dlp_reminder_days?: number
          id?: string
          is_archived?: boolean
          location?: string | null
          main_contractor?: string | null
          name: string
          permit_reminder_days?: number
          timezone?: string
          updated_at?: string
        }
        Update: {
          baseline_end?: string
          baseline_start?: string
          budget_alert_pct?: number
          client_name?: string | null
          code?: string
          created_at?: string
          created_by?: string | null
          critical_delay_days?: number
          dlp_reminder_days?: number
          id?: string
          is_archived?: boolean
          location?: string | null
          main_contractor?: string | null
          name?: string
          permit_reminder_days?: number
          timezone?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "projects_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      site_diary_entries: {
        Row: {
          author_id: string
          created_at: string
          entry_date: string
          equipment_on_site: string | null
          id: string
          project_id: string
          status: Database["public"]["Enums"]["diary_status"]
          submitted_at: string | null
          updated_at: string
          visitors: string | null
          weather: Database["public"]["Enums"]["weather"]
          weather_note: string | null
          work_summary: string
        }
        Insert: {
          author_id?: string
          created_at?: string
          entry_date: string
          equipment_on_site?: string | null
          id?: string
          project_id: string
          status?: Database["public"]["Enums"]["diary_status"]
          submitted_at?: string | null
          updated_at?: string
          visitors?: string | null
          weather: Database["public"]["Enums"]["weather"]
          weather_note?: string | null
          work_summary?: string
        }
        Update: {
          author_id?: string
          created_at?: string
          entry_date?: string
          equipment_on_site?: string | null
          id?: string
          project_id?: string
          status?: Database["public"]["Enums"]["diary_status"]
          submitted_at?: string | null
          updated_at?: string
          visitors?: string | null
          weather?: Database["public"]["Enums"]["weather"]
          weather_note?: string | null
          work_summary?: string
        }
        Relationships: [
          {
            foreignKeyName: "site_diary_entries_author_id_fkey"
            columns: ["author_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "site_diary_entries_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
      }
      vendor_ratings: {
        Row: {
          comment: string | null
          project_id: string
          quality: number
          rated_at: string
          rated_by: string
          timeliness: number
          work_order_id: string
        }
        Insert: {
          comment?: string | null
          project_id: string
          quality: number
          rated_at?: string
          rated_by?: string
          timeliness: number
          work_order_id: string
        }
        Update: {
          comment?: string | null
          project_id?: string
          quality?: number
          rated_at?: string
          rated_by?: string
          timeliness?: number
          work_order_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "vendor_ratings_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "vendor_ratings_rated_by_fkey"
            columns: ["rated_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "vendor_ratings_work_order_id_fkey"
            columns: ["work_order_id"]
            isOneToOne: true
            referencedRelation: "work_orders"
            referencedColumns: ["id"]
          },
        ]
      }
      vendors: {
        Row: {
          address: string | null
          contact_name: string | null
          created_at: string
          created_by: string | null
          email: string | null
          gstin: string | null
          id: string
          is_active: boolean
          name: string
          payment_terms: string | null
          phone: string | null
          project_id: string
          trade: Database["public"]["Enums"]["trade"]
          updated_at: string
        }
        Insert: {
          address?: string | null
          contact_name?: string | null
          created_at?: string
          created_by?: string | null
          email?: string | null
          gstin?: string | null
          id?: string
          is_active?: boolean
          name: string
          payment_terms?: string | null
          phone?: string | null
          project_id: string
          trade: Database["public"]["Enums"]["trade"]
          updated_at?: string
        }
        Update: {
          address?: string | null
          contact_name?: string | null
          created_at?: string
          created_by?: string | null
          email?: string | null
          gstin?: string | null
          id?: string
          is_active?: boolean
          name?: string
          payment_terms?: string | null
          phone?: string | null
          project_id?: string
          trade?: Database["public"]["Enums"]["trade"]
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "vendors_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      warranty_items: {
        Row: {
          acknowledged_at: string | null
          activity_id: string | null
          created_at: string
          description: string | null
          dlp_term_id: string | null
          id: string
          location: string | null
          project_id: string
          raised_by: string
          raised_on: string
          resolved_at: string | null
          status: Database["public"]["Enums"]["warranty_status"]
          title: string
          updated_at: string
          vendor_id: string
          vendor_response: string | null
        }
        Insert: {
          acknowledged_at?: string | null
          activity_id?: string | null
          created_at?: string
          description?: string | null
          dlp_term_id?: string | null
          id?: string
          location?: string | null
          project_id: string
          raised_by?: string
          raised_on?: string
          resolved_at?: string | null
          status?: Database["public"]["Enums"]["warranty_status"]
          title: string
          updated_at?: string
          vendor_id: string
          vendor_response?: string | null
        }
        Update: {
          acknowledged_at?: string | null
          activity_id?: string | null
          created_at?: string
          description?: string | null
          dlp_term_id?: string | null
          id?: string
          location?: string | null
          project_id?: string
          raised_by?: string
          raised_on?: string
          resolved_at?: string | null
          status?: Database["public"]["Enums"]["warranty_status"]
          title?: string
          updated_at?: string
          vendor_id?: string
          vendor_response?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "warranty_items_project_id_activity_id_fkey"
            columns: ["project_id", "activity_id"]
            isOneToOne: false
            referencedRelation: "activities"
            referencedColumns: ["project_id", "id"]
          },
          {
            foreignKeyName: "warranty_items_project_id_dlp_term_id_fkey"
            columns: ["project_id", "dlp_term_id"]
            isOneToOne: false
            referencedRelation: "dlp_terms"
            referencedColumns: ["project_id", "id"]
          },
          {
            foreignKeyName: "warranty_items_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "warranty_items_raised_by_fkey"
            columns: ["raised_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "warranty_items_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "vendors"
            referencedColumns: ["id"]
          },
        ]
      }
      work_order_activities: {
        Row: {
          activity_id: string
          agreed_rate_paise: number | null
          project_id: string
          work_order_id: string
        }
        Insert: {
          activity_id: string
          agreed_rate_paise?: number | null
          project_id: string
          work_order_id: string
        }
        Update: {
          activity_id?: string
          agreed_rate_paise?: number | null
          project_id?: string
          work_order_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "work_order_activities_project_id_activity_id_fkey"
            columns: ["project_id", "activity_id"]
            isOneToOne: false
            referencedRelation: "activities"
            referencedColumns: ["project_id", "id"]
          },
          {
            foreignKeyName: "work_order_activities_project_id_work_order_id_fkey"
            columns: ["project_id", "work_order_id"]
            isOneToOne: false
            referencedRelation: "work_orders"
            referencedColumns: ["project_id", "id"]
          },
        ]
      }
      work_orders: {
        Row: {
          contract_value_paise: number
          created_at: string
          created_by: string | null
          end_date: string | null
          id: string
          number: string
          project_id: string
          retention_pct: number
          scope: string | null
          start_date: string | null
          status: Database["public"]["Enums"]["work_order_status"]
          title: string
          updated_at: string
          vendor_id: string
        }
        Insert: {
          contract_value_paise?: number
          created_at?: string
          created_by?: string | null
          end_date?: string | null
          id?: string
          number: string
          project_id: string
          retention_pct?: number
          scope?: string | null
          start_date?: string | null
          status?: Database["public"]["Enums"]["work_order_status"]
          title: string
          updated_at?: string
          vendor_id: string
        }
        Update: {
          contract_value_paise?: number
          created_at?: string
          created_by?: string | null
          end_date?: string | null
          id?: string
          number?: string
          project_id?: string
          retention_pct?: number
          scope?: string | null
          start_date?: string | null
          status?: Database["public"]["Enums"]["work_order_status"]
          title?: string
          updated_at?: string
          vendor_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "work_orders_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "work_orders_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "work_orders_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "vendors"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      boq_actuals: {
        Row: {
          actual_paise: number | null
          baseline_amount_paise: number | null
          boq_item_id: string | null
          current_amount_paise: number | null
          phase_id: string | null
          project_id: string | null
          trade: Database["public"]["Enums"]["trade"] | null
          utilised_pct: number | null
        }
        Relationships: [
          {
            foreignKeyName: "boq_items_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "boq_items_project_id_phase_id_fkey"
            columns: ["project_id", "phase_id"]
            isOneToOne: false
            referencedRelation: "phases"
            referencedColumns: ["project_id", "id"]
          },
        ]
      }
      material_stock: {
        Row: {
          is_low: boolean | null
          material_id: string | null
          on_hand: number | null
          project_id: string | null
          reorder_level: number | null
        }
        Relationships: [
          {
            foreignKeyName: "material_movements_material_id_fkey"
            columns: ["material_id"]
            isOneToOne: false
            referencedRelation: "materials"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "material_movements_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
      }
      phase_progress: {
        Row: {
          activities: number | null
          completed: number | null
          phase_id: string | null
          planned_end: string | null
          planned_start: string | null
          project_id: string | null
          weighted_progress: number | null
        }
        Relationships: [
          {
            foreignKeyName: "activities_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "activities_project_id_phase_id_fkey"
            columns: ["project_id", "phase_id"]
            isOneToOne: false
            referencedRelation: "phases"
            referencedColumns: ["project_id", "id"]
          },
        ]
      }
      vendor_balances: {
        Row: {
          approved_paise: number | null
          invoiced_paise: number | null
          paid_paise: number | null
          project_id: string | null
          vendor_id: string | null
        }
        Relationships: [
          {
            foreignKeyName: "invoices_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "invoices_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "vendors"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Functions: {
      implement_change_order: { Args: { p_id: string }; Returns: undefined }
      next_change_order_number: { Args: { p_project: string }; Returns: string }
      set_member_phone: { Args: { p_project: string; p_user: string; p_phone: string }; Returns: string | null }
      delete_diary_draft: { Args: { p_diary: string }; Returns: string[] }
    }
    Enums: {
      activity_status: "not_started" | "in_progress" | "completed" | "on_hold"
      co_kind: "addition" | "omission"
      co_status: "draft" | "submitted" | "approved" | "rejected" | "implemented"
      diary_status: "draft" | "submitted"
      doc_category:
        | "drawing"
        | "permit"
        | "contract"
        | "certificate"
        | "license"
        | "insurance"
        | "other"
      idle_reason:
        | "breakdown"
        | "strike"
        | "no_fuel"
        | "no_operator"
        | "weather"
        | "no_work"
        | "other"
      indent_status:
        | "submitted"
        | "approved"
        | "rejected"
        | "partially_received"
        | "received"
        | "cancelled"
      invoice_status:
        | "submitted"
        | "approved"
        | "rejected"
        | "partially_paid"
        | "paid"
      media_kind: "photo" | "video" | "pdf" | "other"
      member_role: "admin" | "pm" | "site_engineer" | "contractor"
      milestone_status: "not_due" | "due" | "approved" | "paid"
      movement_type: "opening" | "receipt" | "consumption" | "adjustment"
      notification_kind:
        | "activity_due"
        | "activity_overdue"
        | "indent_pending"
        | "indent_decided"
        | "invoice_pending"
        | "budget_threshold"
        | "payment_due"
        | "permit_expiry"
        | "dlp_expiry"
        | "maintenance_due"
        | "missing_diary"
        | "change_order"
      ownership: "owned" | "rented"
      permit_status: "applied" | "approved" | "rejected" | "expired"
      phase_kind:
        | "foundation"
        | "basement"
        | "floor"
        | "external"
        | "handover"
        | "other"
      rate_unit: "hour" | "day" | "month"
      remark_kind: "note" | "delay" | "ground" | "access" | "equipment"
      trade:
        | "earthwork"
        | "rcc"
        | "masonry"
        | "plastering"
        | "joinery"
        | "plumbing"
        | "electrical"
        | "flooring"
        | "painting"
        | "waterproofing"
        | "general"
      warranty_status:
        | "reported"
        | "acknowledged"
        | "in_progress"
        | "resolved"
        | "disputed"
      weather: "sunny" | "cloudy" | "rain" | "heavy_rain" | "windy" | "other"
      work_order_status: "draft" | "active" | "completed" | "terminated"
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
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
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
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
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
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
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
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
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
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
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
      activity_status: ["not_started", "in_progress", "completed", "on_hold"],
      co_kind: ["addition", "omission"],
      co_status: ["draft", "submitted", "approved", "rejected", "implemented"],
      diary_status: ["draft", "submitted"],
      doc_category: [
        "drawing",
        "permit",
        "contract",
        "certificate",
        "license",
        "insurance",
        "other",
      ],
      idle_reason: [
        "breakdown",
        "strike",
        "no_fuel",
        "no_operator",
        "weather",
        "no_work",
        "other",
      ],
      indent_status: [
        "submitted",
        "approved",
        "rejected",
        "partially_received",
        "received",
        "cancelled",
      ],
      invoice_status: [
        "submitted",
        "approved",
        "rejected",
        "partially_paid",
        "paid",
      ],
      media_kind: ["photo", "video", "pdf", "other"],
      member_role: ["admin", "pm", "site_engineer", "contractor"],
      milestone_status: ["not_due", "due", "approved", "paid"],
      movement_type: ["opening", "receipt", "consumption", "adjustment"],
      notification_kind: [
        "activity_due",
        "activity_overdue",
        "indent_pending",
        "indent_decided",
        "invoice_pending",
        "budget_threshold",
        "payment_due",
        "permit_expiry",
        "dlp_expiry",
        "maintenance_due",
        "missing_diary",
        "change_order",
      ],
      ownership: ["owned", "rented"],
      permit_status: ["applied", "approved", "rejected", "expired"],
      phase_kind: [
        "foundation",
        "basement",
        "floor",
        "external",
        "handover",
        "other",
      ],
      rate_unit: ["hour", "day", "month"],
      remark_kind: ["note", "delay", "ground", "access", "equipment"],
      trade: [
        "earthwork",
        "rcc",
        "masonry",
        "plastering",
        "joinery",
        "plumbing",
        "electrical",
        "flooring",
        "painting",
        "waterproofing",
        "general",
      ],
      warranty_status: [
        "reported",
        "acknowledged",
        "in_progress",
        "resolved",
        "disputed",
      ],
      weather: ["sunny", "cloudy", "rain", "heavy_rain", "windy", "other"],
      work_order_status: ["draft", "active", "completed", "terminated"],
    },
  },
} as const
