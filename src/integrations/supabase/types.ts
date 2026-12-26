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
    PostgrestVersion: "14.18"
  }
  public: {
    Tables: {
      booking_items: {
        Row: {
          book_by: string | null
          booked_by_member_id: string | null
          group_id: string
          kind: string
          price_approved: boolean
          price_per_person: number | null
          ref_id: string
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          book_by?: string | null
          booked_by_member_id?: string | null
          group_id: string
          kind: string
          price_approved?: boolean
          price_per_person?: number | null
          ref_id: string
          status?: string
          updated_at?: string
        }
        Update: {
          book_by?: string | null
          booked_by_member_id?: string | null
          group_id?: string
          kind?: string
          price_approved?: boolean
          price_per_person?: number | null
          ref_id?: string
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "booking_items_booked_by_member_id_fkey"
            columns: ["booked_by_member_id"]
            isOneToOne: false
            referencedRelation: "group_members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "booking_items_group_id_fkey"
            columns: ["group_id"]
            isOneToOne: false
            referencedRelation: "trip_groups"
            referencedColumns: ["id"]
          },
        ]
      }
      group_activities: {
        Row: {
          category: string
          cost_per_person: number | null
          created_at: string
          duration_hours: number | null
          group_id: string
          id: string
          link: string | null
          member_id: string
          name: string
          notes: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          category?: string
          cost_per_person?: number | null
          created_at?: string
          duration_hours?: number | null
          group_id: string
          id?: string
          link?: string | null
          member_id: string
          name: string
          notes?: string
          updated_at?: string
        }
        Update: {
          category?: string
          cost_per_person?: number | null
          created_at?: string
          duration_hours?: number | null
          group_id?: string
          id?: string
          link?: string | null
          member_id?: string
          name?: string
          notes?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "group_activities_group_id_fkey"
            columns: ["group_id"]
            isOneToOne: false
            referencedRelation: "trip_groups"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "group_activities_member_id_fkey"
            columns: ["member_id"]
            isOneToOne: false
            referencedRelation: "group_members"
            referencedColumns: ["id"]
          },
        ]
      }
      group_guests: {
        Row: {
          covered: boolean
          created_at: string
          group_id: string
          id: string
          member_id: string | null
          name: string
          owner_user_id: string | null
          phone: string | null
        }
        ComputedFields: never
        Insert: {
          covered?: boolean
          created_at?: string
          group_id: string
          id?: string
          member_id?: string | null
          name: string
          owner_user_id?: string | null
          phone?: string | null
        }
        Update: {
          covered?: boolean
          created_at?: string
          group_id?: string
          id?: string
          member_id?: string | null
          name?: string
          owner_user_id?: string | null
          phone?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "group_guests_group_id_fkey"
            columns: ["group_id"]
            isOneToOne: false
            referencedRelation: "trip_groups"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "group_guests_member_id_fkey"
            columns: ["member_id"]
            isOneToOne: false
            referencedRelation: "group_members"
            referencedColumns: ["id"]
          },
        ]
      }
      group_members: {
        Row: {
          group_id: string
          id: string
          is_organizer: boolean
          joined_at: string
          name: string
          origin: string | null
          token_hash: string
        }
        ComputedFields: never
        Insert: {
          group_id: string
          id?: string
          is_organizer?: boolean
          joined_at?: string
          name: string
          origin?: string | null
          token_hash: string
        }
        Update: {
          group_id?: string
          id?: string
          is_organizer?: boolean
          joined_at?: string
          name?: string
          origin?: string | null
          token_hash?: string
        }
        Relationships: [
          {
            foreignKeyName: "group_members_group_id_fkey"
            columns: ["group_id"]
            isOneToOne: false
            referencedRelation: "trip_groups"
            referencedColumns: ["id"]
          },
        ]
      }
      guest_list_requests: {
        Row: {
          id: string
          kind: string
          requested_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          id?: string
          kind: string
          requested_at?: string
          user_id: string
        }
        Update: {
          id?: string
          kind?: string
          requested_at?: string
          user_id?: string
        }
        Relationships: []
      }
      listing_link_requests: {
        Row: {
          id: string
          ip_hash: string
          requested_at: string
        }
        ComputedFields: never
        Insert: {
          id?: string
          ip_hash: string
          requested_at?: string
        }
        Update: {
          id?: string
          ip_hash?: string
          requested_at?: string
        }
        Relationships: []
      }
      payment_notes: {
        Row: {
          amount: number
          created_at: string
          group_id: string
          id: string
          member_id: string
          method: string | null
          note: string
          payment_id: string | null
          resolved_at: string | null
          status: string
        }
        ComputedFields: never
        Insert: {
          amount: number
          created_at?: string
          group_id: string
          id?: string
          member_id: string
          method?: string | null
          note?: string
          payment_id?: string | null
          resolved_at?: string | null
          status?: string
        }
        Update: {
          amount?: number
          created_at?: string
          group_id?: string
          id?: string
          member_id?: string
          method?: string | null
          note?: string
          payment_id?: string | null
          resolved_at?: string | null
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "payment_notes_group_id_fkey"
            columns: ["group_id"]
            isOneToOne: false
            referencedRelation: "trip_groups"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payment_notes_member_id_fkey"
            columns: ["member_id"]
            isOneToOne: false
            referencedRelation: "group_members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payment_notes_payment_id_fkey"
            columns: ["payment_id"]
            isOneToOne: false
            referencedRelation: "payments"
            referencedColumns: ["id"]
          },
        ]
      }
      payments: {
        Row: {
          amount: number
          group_id: string
          id: string
          member_id: string
          method: string
          note: string
          owed_at_record: number
          received_at: string
        }
        ComputedFields: never
        Insert: {
          amount: number
          group_id: string
          id?: string
          member_id: string
          method: string
          note?: string
          owed_at_record?: number
          received_at?: string
        }
        Update: {
          amount?: number
          group_id?: string
          id?: string
          member_id?: string
          method?: string
          note?: string
          owed_at_record?: number
          received_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "payments_group_id_fkey"
            columns: ["group_id"]
            isOneToOne: false
            referencedRelation: "trip_groups"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payments_member_id_fkey"
            columns: ["member_id"]
            isOneToOne: false
            referencedRelation: "group_members"
            referencedColumns: ["id"]
          },
        ]
      }
      phone_code_requests: {
        Row: {
          id: string
          phone_hash: string
          requested_at: string
        }
        ComputedFields: never
        Insert: {
          id?: string
          phone_hash: string
          requested_at?: string
        }
        Update: {
          id?: string
          phone_hash?: string
          requested_at?: string
        }
        Relationships: []
      }
      poll_items: {
        Row: {
          anonymous: boolean
          created_at: string
          deadline: string | null
          group_id: string
          id: string
          kind: string
          label: string
          locked: boolean
          not_picked: boolean
          ref_id: string
        }
        ComputedFields: never
        Insert: {
          anonymous?: boolean
          created_at?: string
          deadline?: string | null
          group_id: string
          id?: string
          kind: string
          label: string
          locked?: boolean
          not_picked?: boolean
          ref_id: string
        }
        Update: {
          anonymous?: boolean
          created_at?: string
          deadline?: string | null
          group_id?: string
          id?: string
          kind?: string
          label?: string
          locked?: boolean
          not_picked?: boolean
          ref_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "poll_items_group_id_fkey"
            columns: ["group_id"]
            isOneToOne: false
            referencedRelation: "trip_groups"
            referencedColumns: ["id"]
          },
        ]
      }
      poll_votes: {
        Row: {
          choice: string
          member_id: string
          poll_item_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          choice: string
          member_id: string
          poll_item_id: string
          updated_at?: string
        }
        Update: {
          choice?: string
          member_id?: string
          poll_item_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "poll_votes_member_id_fkey"
            columns: ["member_id"]
            isOneToOne: false
            referencedRelation: "group_members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "poll_votes_poll_item_id_fkey"
            columns: ["poll_item_id"]
            isOneToOne: false
            referencedRelation: "poll_items"
            referencedColumns: ["id"]
          },
        ]
      }
      profiles: {
        Row: {
          avatar_url: string | null
          display_name: string
          id: string
          preferences: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          avatar_url?: string | null
          display_name?: string
          id: string
          preferences?: NonNullable<Json>
        }
        Update: {
          avatar_url?: string | null
          display_name?: string
          id?: string
          preferences?: NonNullable<Json>
        }
        Relationships: []
      }
      trip_groups: {
        Row: {
          auto_vote_activities: boolean
          created_at: string
          id: string
          invite_key: string | null
          owner_user_id: string | null
          payment_settings: NonNullable<Json>
          plan_ready: boolean
          results_review: Json | null
          source_trip_id: string | null
          status: string
          trip: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          auto_vote_activities?: boolean
          created_at?: string
          id?: string
          invite_key?: string | null
          owner_user_id?: string | null
          payment_settings?: NonNullable<Json>
          plan_ready?: boolean
          results_review?: Json | null
          source_trip_id?: string | null
          status?: string
          trip: NonNullable<Json>
        }
        Update: {
          auto_vote_activities?: boolean
          created_at?: string
          id?: string
          invite_key?: string | null
          owner_user_id?: string | null
          payment_settings?: NonNullable<Json>
          plan_ready?: boolean
          results_review?: Json | null
          source_trip_id?: string | null
          status?: string
          trip?: NonNullable<Json>
        }
        Relationships: []
      }
      trips: {
        Row: {
          check_in: string
          check_out: string
          created_at: string
          data: NonNullable<Json>
          destination: string
          guest_token: string | null
          id: string
          is_shared: boolean
          itinerary_data: NonNullable<Json>
          name: string
          number_of_people: number
          owner_user_id: string | null
          preferences: NonNullable<Json>
          selected_activities: NonNullable<Json>
          selected_flights: NonNullable<Json>
          selected_stay_options: NonNullable<Json>
          status: string
          trip_type: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          check_in?: string
          check_out?: string
          created_at?: string
          data: NonNullable<Json>
          destination?: string
          guest_token?: string | null
          id?: string
          is_shared?: boolean
          itinerary_data?: NonNullable<Json>
          name?: string
          number_of_people?: number
          owner_user_id?: string | null
          preferences?: NonNullable<Json>
          selected_activities?: NonNullable<Json>
          selected_flights?: NonNullable<Json>
          selected_stay_options?: NonNullable<Json>
          status?: string
          trip_type?: string
          updated_at?: string
        }
        Update: {
          check_in?: string
          check_out?: string
          created_at?: string
          data?: NonNullable<Json>
          destination?: string
          guest_token?: string | null
          id?: string
          is_shared?: boolean
          itinerary_data?: NonNullable<Json>
          name?: string
          number_of_people?: number
          owner_user_id?: string | null
          preferences?: NonNullable<Json>
          selected_activities?: NonNullable<Json>
          selected_flights?: NonNullable<Json>
          selected_stay_options?: NonNullable<Json>
          status?: string
          trip_type?: string
          updated_at?: string
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      cast_group_vote: {
        Args: {
          p_choice: string
          p_group_id: string
          p_member_id: string
          p_poll_id: string
        }
        Returns: Json
      }
      finalize_group_results: {
        Args: {
          p_expected_polls: Json
          p_expected_trip: Json
          p_final_trip: Json
          p_group_id: string
          p_selected_poll_ids: string[]
        }
        Returns: Json
      }
      remove_group_guest: {
        Args: { p_group_id: string; p_guest_id: string; p_new_key: string }
        Returns: string
      }
      reopen_group_results: {
        Args: { p_group_id: string; p_status?: string }
        Returns: Json
      }
      resolve_payment_note: {
        Args: {
          p_actor_id: string
          p_confirm: boolean
          p_group_id: string
          p_method: string
          p_note_id: string
          p_owed: number
        }
        Returns: undefined
      }
      save_group_booking: {
        Args: {
          p_actor_id: string
          p_assignee_id: string
          p_book_by: string
          p_group_id: string
          p_kind: string
          p_price: number
          p_ref_id: string
          p_status: string
        }
        Returns: undefined
      }
      send_payment_note: {
        Args: {
          p_amount: number
          p_group_id: string
          p_member_id: string
          p_note: string
        }
        Returns: string
      }
      set_activity_vote: {
        Args: {
          p_group_id: string
          p_label: string
          p_member_id: string
          p_on: boolean
          p_ref_id: string
        }
        Returns: Json
      }
      set_group_status: {
        Args: { p_group_id: string; p_status: string }
        Returns: Json
      }
      sync_group_trip: {
        Args: { p_status: string; p_trip: Json; p_trip_id: string }
        Returns: undefined
      }
    }
    Enums: {
      [_ in never]: never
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
    Enums: {},
  },
} as const
