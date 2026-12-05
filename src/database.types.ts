export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  graphql_public: {
    Tables: {
      [_ in never]: never
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      graphql: {
        Args: {
          extensions?: Json
          operationName?: string
          query?: string
          variables?: Json
        }
        Returns: Json
      }
    }
    Enums: {
      [_ in never]: never
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
  public: {
    Tables: {
      agencies: {
        Row: {
          id: string
          name: string
        }
        ComputedFields: never
        Insert: {
          id?: string
          name: string
        }
        Update: {
          id?: string
          name?: string
        }
        Relationships: []
      }
      call_tracker_connections: {
        Row: {
          agency_id: string
          api_key: string
          api_url: string
          id: string
          webhook_secret: string
        }
        ComputedFields: never
        Insert: {
          agency_id: string
          api_key: string
          api_url: string
          id?: string
          webhook_secret: string
        }
        Update: {
          agency_id?: string
          api_key?: string
          api_url?: string
          id?: string
          webhook_secret?: string
        }
        Relationships: [
          {
            foreignKeyName: 'call_tracker_connections_agency_id_fkey'
            columns: ['agency_id']
            isOneToOne: false
            referencedRelation: 'agencies'
            referencedColumns: ['id']
          },
        ]
      }
      clients: {
        Row: {
          active: boolean
          agency_id: string
          id: string
          jobs_access: string
          jobs_key_set: boolean
          jobs_system: string
          name: string
          owner_name: string
          service_area: string
          sites: string[]
          trade: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          agency_id: string
          id?: string
          jobs_access?: string
          jobs_key_set?: boolean
          jobs_system?: string
          name: string
          owner_name?: string
          service_area?: string
          sites?: string[]
          trade?: string
        }
        Update: {
          active?: boolean
          agency_id?: string
          id?: string
          jobs_access?: string
          jobs_key_set?: boolean
          jobs_system?: string
          name?: string
          owner_name?: string
          service_area?: string
          sites?: string[]
          trade?: string
        }
        Relationships: [
          {
            foreignKeyName: 'clients_agency_id_fkey'
            columns: ['agency_id']
            isOneToOne: false
            referencedRelation: 'agencies'
            referencedColumns: ['id']
          },
        ]
      }
      companies: {
        Row: {
          agency_id: string
          connection_id: string
          delivery_id: number
          name: string
          tracker_id: string
        }
        ComputedFields: never
        Insert: {
          agency_id: string
          connection_id: string
          delivery_id: number
          name: string
          tracker_id: string
        }
        Update: {
          agency_id?: string
          connection_id?: string
          delivery_id?: number
          name?: string
          tracker_id?: string
        }
        Relationships: [
          {
            foreignKeyName: 'companies_connection_id_agency_id_fkey'
            columns: ['connection_id', 'agency_id']
            isOneToOne: false
            referencedRelation: 'call_tracker_connections'
            referencedColumns: ['id', 'agency_id']
          },
          {
            foreignKeyName: 'companies_delivery_id_fkey'
            columns: ['delivery_id']
            isOneToOne: false
            referencedRelation: 'deliveries'
            referencedColumns: ['id']
          },
        ]
      }
      company_links: {
        Row: {
          agency_id: string
          client_id: string
          company_id: string
          connection_id: string
        }
        ComputedFields: never
        Insert: {
          agency_id: string
          client_id: string
          company_id: string
          connection_id: string
        }
        Update: {
          agency_id?: string
          client_id?: string
          company_id?: string
          connection_id?: string
        }
        Relationships: [
          {
            foreignKeyName: 'company_links_client_id_agency_id_fkey'
            columns: ['client_id', 'agency_id']
            isOneToOne: false
            referencedRelation: 'clients'
            referencedColumns: ['id', 'agency_id']
          },
          {
            foreignKeyName: 'company_links_connection_id_agency_id_fkey'
            columns: ['connection_id', 'agency_id']
            isOneToOne: false
            referencedRelation: 'call_tracker_connections'
            referencedColumns: ['id', 'agency_id']
          },
        ]
      }
      deliveries: {
        Row: {
          about: string | null
          accepted: boolean
          agency_id: string
          body: string
          channel: Database['public']['Enums']['channel']
          connection_id: string
          content_type: string | null
          id: number
          item_count: number | null
          kind: Database['public']['Enums']['delivery_kind']
          received_at: string
          refused_because: string | null
          request: string
          signature: string | null
          status: number | null
        }
        ComputedFields: never
        Insert: {
          about?: string | null
          accepted: boolean
          agency_id: string
          body: string
          channel: Database['public']['Enums']['channel']
          connection_id: string
          content_type?: string | null
          id?: never
          item_count?: number | null
          kind: Database['public']['Enums']['delivery_kind']
          received_at: string
          refused_because?: string | null
          request: string
          signature?: string | null
          status?: number | null
        }
        Update: {
          about?: string | null
          accepted?: boolean
          agency_id?: string
          body?: string
          channel?: Database['public']['Enums']['channel']
          connection_id?: string
          content_type?: string | null
          id?: never
          item_count?: number | null
          kind?: Database['public']['Enums']['delivery_kind']
          received_at?: string
          refused_because?: string | null
          request?: string
          signature?: string | null
          status?: number | null
        }
        Relationships: [
          {
            foreignKeyName: 'deliveries_connection_id_agency_id_fkey'
            columns: ['connection_id', 'agency_id']
            isOneToOne: false
            referencedRelation: 'call_tracker_connections'
            referencedColumns: ['id', 'agency_id']
          },
        ]
      }
      domains: {
        Row: {
          agency_id: string
          client_id: string
          dns: string
          id: string
          mail: string
          name: string
          owner: string
          role: string
          domain_summary: Json | null
        }
        ComputedFields: 'domain_summary'
        Insert: {
          agency_id: string
          client_id: string
          dns?: string
          id?: string
          mail?: string
          name: string
          owner?: string
          role: string
        }
        Update: {
          agency_id?: string
          client_id?: string
          dns?: string
          id?: string
          mail?: string
          name?: string
          owner?: string
          role?: string
        }
        Relationships: [
          {
            foreignKeyName: 'domains_client_id_agency_id_fkey'
            columns: ['client_id', 'agency_id']
            isOneToOne: false
            referencedRelation: 'clients'
            referencedColumns: ['id', 'agency_id']
          },
        ]
      }
      global_recipient_offs: {
        Row: {
          agency_id: string
          client_id: string
          recipient_id: string
        }
        ComputedFields: never
        Insert: {
          agency_id: string
          client_id: string
          recipient_id: string
        }
        Update: {
          agency_id?: string
          client_id?: string
          recipient_id?: string
        }
        Relationships: [
          {
            foreignKeyName: 'global_recipient_offs_client_id_agency_id_fkey'
            columns: ['client_id', 'agency_id']
            isOneToOne: false
            referencedRelation: 'clients'
            referencedColumns: ['id', 'agency_id']
          },
          {
            foreignKeyName: 'global_recipient_offs_recipient_id_fkey'
            columns: ['recipient_id']
            isOneToOne: false
            referencedRelation: 'recipients'
            referencedColumns: ['id']
          },
        ]
      }
      health: {
        Row: {
          agency_id: string
          checked_at: string
          connection_id: string
          failing_since: string | null
          first_checked_at: string
          message: string | null
          part: Database['public']['Enums']['health_part']
          status: Database['public']['Enums']['health_status']
        }
        ComputedFields: never
        Insert: {
          agency_id: string
          checked_at: string
          connection_id: string
          failing_since?: string | null
          first_checked_at: string
          message?: string | null
          part: Database['public']['Enums']['health_part']
          status: Database['public']['Enums']['health_status']
        }
        Update: {
          agency_id?: string
          checked_at?: string
          connection_id?: string
          failing_since?: string | null
          first_checked_at?: string
          message?: string | null
          part?: Database['public']['Enums']['health_part']
          status?: Database['public']['Enums']['health_status']
        }
        Relationships: [
          {
            foreignKeyName: 'health_connection_id_agency_id_fkey'
            columns: ['connection_id', 'agency_id']
            isOneToOne: false
            referencedRelation: 'call_tracker_connections'
            referencedColumns: ['id', 'agency_id']
          },
        ]
      }
      health_changes: {
        Row: {
          agency_id: string
          at: string
          connection_id: string
          from_status: Database['public']['Enums']['health_status'] | null
          id: number
          message: string | null
          part: Database['public']['Enums']['health_part']
          to_status: Database['public']['Enums']['health_status']
        }
        ComputedFields: never
        Insert: {
          agency_id: string
          at: string
          connection_id: string
          from_status?: Database['public']['Enums']['health_status'] | null
          id?: never
          message?: string | null
          part: Database['public']['Enums']['health_part']
          to_status: Database['public']['Enums']['health_status']
        }
        Update: {
          agency_id?: string
          at?: string
          connection_id?: string
          from_status?: Database['public']['Enums']['health_status'] | null
          id?: never
          message?: string | null
          part?: Database['public']['Enums']['health_part']
          to_status?: Database['public']['Enums']['health_status']
        }
        Relationships: [
          {
            foreignKeyName: 'health_changes_connection_id_agency_id_fkey'
            columns: ['connection_id', 'agency_id']
            isOneToOne: false
            referencedRelation: 'call_tracker_connections'
            referencedColumns: ['id', 'agency_id']
          },
        ]
      }
      jobs_keys: {
        Row: {
          agency_id: string
          client_id: string
          key: string
        }
        ComputedFields: never
        Insert: {
          agency_id: string
          client_id: string
          key: string
        }
        Update: {
          agency_id?: string
          client_id?: string
          key?: string
        }
        Relationships: [
          {
            foreignKeyName: 'jobs_keys_client_id_agency_id_fkey'
            columns: ['client_id', 'agency_id']
            isOneToOne: false
            referencedRelation: 'clients'
            referencedColumns: ['id', 'agency_id']
          },
        ]
      }
      leads: {
        Row: {
          agency_id: string
          client_id: string
          id: string
          number: string
        }
        ComputedFields: never
        Insert: {
          agency_id: string
          client_id: string
          id?: string
          number: string
        }
        Update: {
          agency_id?: string
          client_id?: string
          id?: string
          number?: string
        }
        Relationships: [
          {
            foreignKeyName: 'leads_client_id_agency_id_fkey'
            columns: ['client_id', 'agency_id']
            isOneToOne: false
            referencedRelation: 'clients'
            referencedColumns: ['id', 'agency_id']
          },
        ]
      }
      messages: {
        Row: {
          agency_id: string
          at: string
          body: string | null
          company_id: string
          connection_id: string
          customer_name: string | null
          customer_number: string
          delivery_id: number
          direction: Database['public']['Enums']['direction']
          duration_seconds: number | null
          from_channel: Database['public']['Enums']['channel']
          id: string
          kind: Database['public']['Enums']['message_kind']
          lead_number: string
          recording_url: string | null
          status: Database['public']['Enums']['call_status'] | null
          tracker_id: string
          tracking_number: string
        }
        ComputedFields: never
        Insert: {
          agency_id: string
          at: string
          body?: string | null
          company_id: string
          connection_id: string
          customer_name?: string | null
          customer_number: string
          delivery_id: number
          direction: Database['public']['Enums']['direction']
          duration_seconds?: number | null
          from_channel: Database['public']['Enums']['channel']
          id?: string
          kind: Database['public']['Enums']['message_kind']
          lead_number?: never
          recording_url?: string | null
          status?: Database['public']['Enums']['call_status'] | null
          tracker_id: string
          tracking_number: string
        }
        Update: {
          agency_id?: string
          at?: string
          body?: string | null
          company_id?: string
          connection_id?: string
          customer_name?: string | null
          customer_number?: string
          delivery_id?: number
          direction?: Database['public']['Enums']['direction']
          duration_seconds?: number | null
          from_channel?: Database['public']['Enums']['channel']
          id?: string
          kind?: Database['public']['Enums']['message_kind']
          lead_number?: never
          recording_url?: string | null
          status?: Database['public']['Enums']['call_status'] | null
          tracker_id?: string
          tracking_number?: string
        }
        Relationships: [
          {
            foreignKeyName: 'messages_connection_id_agency_id_fkey'
            columns: ['connection_id', 'agency_id']
            isOneToOne: false
            referencedRelation: 'call_tracker_connections'
            referencedColumns: ['id', 'agency_id']
          },
          {
            foreignKeyName: 'messages_delivery_id_fkey'
            columns: ['delivery_id']
            isOneToOne: false
            referencedRelation: 'deliveries'
            referencedColumns: ['id']
          },
        ]
      }
      number_setups: {
        Row: {
          agency_id: string
          connection_id: string
          number: string
          rings_to: string
          shown_where: string[]
        }
        ComputedFields: never
        Insert: {
          agency_id: string
          connection_id: string
          number: string
          rings_to?: string
          shown_where?: string[]
        }
        Update: {
          agency_id?: string
          connection_id?: string
          number?: string
          rings_to?: string
          shown_where?: string[]
        }
        Relationships: [
          {
            foreignKeyName: 'number_setups_connection_id_agency_id_fkey'
            columns: ['connection_id', 'agency_id']
            isOneToOne: false
            referencedRelation: 'call_tracker_connections'
            referencedColumns: ['id', 'agency_id']
          },
        ]
      }
      profiles: {
        Row: {
          display_name: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          display_name: string
          user_id: string
        }
        Update: {
          display_name?: string
          user_id?: string
        }
        Relationships: []
      }
      recipients: {
        Row: {
          address: string
          agency_id: string
          channel: string
          client_id: string | null
          enabled: boolean
          id: string
          kinds: string[]
          name: string
          recipient_summary: string | null
        }
        ComputedFields: 'recipient_summary'
        Insert: {
          address: string
          agency_id: string
          channel: string
          client_id?: string | null
          enabled?: boolean
          id?: string
          kinds: string[]
          name: string
        }
        Update: {
          address?: string
          agency_id?: string
          channel?: string
          client_id?: string | null
          enabled?: boolean
          id?: string
          kinds?: string[]
          name?: string
        }
        Relationships: [
          {
            foreignKeyName: 'recipients_agency_id_fkey'
            columns: ['agency_id']
            isOneToOne: false
            referencedRelation: 'agencies'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'recipients_client_id_agency_id_fkey'
            columns: ['client_id', 'agency_id']
            isOneToOne: false
            referencedRelation: 'clients'
            referencedColumns: ['id', 'agency_id']
          },
        ]
      }
      setup_changes: {
        Row: {
          about: string | null
          about_id: string | null
          after: Json | null
          agency_id: string
          at: string
          before: Json | null
          by_email: string
          by_user_id: string
          client_id: string | null
          connection_id: string | null
          field: string
          id: number
          number: string | null
        }
        ComputedFields: never
        Insert: {
          about?: string | null
          about_id?: string | null
          after?: Json | null
          agency_id: string
          at: string
          before?: Json | null
          by_email: string
          by_user_id: string
          client_id?: string | null
          connection_id?: string | null
          field: string
          id?: never
          number?: string | null
        }
        Update: {
          about?: string | null
          about_id?: string | null
          after?: Json | null
          agency_id?: string
          at?: string
          before?: Json | null
          by_email?: string
          by_user_id?: string
          client_id?: string | null
          connection_id?: string | null
          field?: string
          id?: never
          number?: string | null
        }
        Relationships: [
          {
            foreignKeyName: 'setup_changes_client_id_agency_id_fkey'
            columns: ['client_id', 'agency_id']
            isOneToOne: false
            referencedRelation: 'clients'
            referencedColumns: ['id', 'agency_id']
          },
        ]
      }
      staff: {
        Row: {
          agency_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          agency_id: string
          user_id: string
        }
        Update: {
          agency_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: 'staff_agency_id_fkey'
            columns: ['agency_id']
            isOneToOne: false
            referencedRelation: 'agencies'
            referencedColumns: ['id']
          },
        ]
      }
      tracking_numbers: {
        Row: {
          active: boolean
          agency_id: string
          company_id: string
          connection_id: string
          delivery_id: number
          number: string
          source: string
          tracker_id: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          agency_id: string
          company_id: string
          connection_id: string
          delivery_id: number
          number: string
          source: string
          tracker_id: string
        }
        Update: {
          active?: boolean
          agency_id?: string
          company_id?: string
          connection_id?: string
          delivery_id?: number
          number?: string
          source?: string
          tracker_id?: string
        }
        Relationships: [
          {
            foreignKeyName: 'tracking_numbers_connection_id_agency_id_fkey'
            columns: ['connection_id', 'agency_id']
            isOneToOne: false
            referencedRelation: 'call_tracker_connections'
            referencedColumns: ['id', 'agency_id']
          },
          {
            foreignKeyName: 'tracking_numbers_delivery_id_fkey'
            columns: ['delivery_id']
            isOneToOne: false
            referencedRelation: 'deliveries'
            referencedColumns: ['id']
          },
        ]
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      apply_domain_changes: {
        Args: {
          agency: string
          at: string
          client: string
          items: Json
          who: string
          who_email: string
        }
        Returns: undefined
      }
      apply_recipient_changes: {
        Args: {
          agency: string
          at: string
          client: string
          items: Json
          who: string
          who_email: string
        }
        Returns: undefined
      }
      change_client_setup: {
        Args: { at: string; changes: Json; client_id?: string }
        Returns: string
      }
      change_global_recipients: {
        Args: { at: string; changes: Json }
        Returns: undefined
      }
      client_messages: {
        Args: { client_id: string }
        Returns: {
          agency_id: string
          at: string
          body: string | null
          company_id: string
          connection_id: string
          customer_name: string | null
          customer_number: string
          delivery_id: number
          direction: Database['public']['Enums']['direction']
          duration_seconds: number | null
          from_channel: Database['public']['Enums']['channel']
          id: string
          kind: Database['public']['Enums']['message_kind']
          lead_number: string
          recording_url: string | null
          status: Database['public']['Enums']['call_status'] | null
          tracker_id: string
          tracking_number: string
        }[]
        SetofOptions: {
          from: '*'
          to: 'messages'
          isOneToOne: false
          isSetofReturn: true
        }
      }
      client_recording_attempts: {
        Args: { client_id: string; since: string }
        Returns: {
          about: string | null
          accepted: boolean
          agency_id: string
          body: string
          channel: Database['public']['Enums']['channel']
          connection_id: string
          content_type: string | null
          id: number
          item_count: number | null
          kind: Database['public']['Enums']['delivery_kind']
          received_at: string
          refused_because: string | null
          request: string
          signature: string | null
          status: number | null
        }[]
        SetofOptions: {
          from: '*'
          to: 'deliveries'
          isOneToOne: false
          isSetofReturn: true
        }
      }
      company_message_counts: {
        Args: Record<PropertyKey, never>
        Returns: {
          calls: number
          company_id: string
          connection_id: string
          texts: number
        }[]
      }
      domain_summary: {
        Args: {
          d: Omit<
            Database['public']['Tables']['domains']['Row'],
            Database['public']['Tables']['domains']['ComputedFields']
          >
        }
        Returns: Json
      }
      e164: { Args: { number: string }; Returns: string }
      lead_messages: {
        Args: { lead_id: string }
        Returns: {
          agency_id: string
          at: string
          body: string | null
          company_id: string
          connection_id: string
          customer_name: string | null
          customer_number: string
          delivery_id: number
          direction: Database['public']['Enums']['direction']
          duration_seconds: number | null
          from_channel: Database['public']['Enums']['channel']
          id: string
          kind: Database['public']['Enums']['message_kind']
          lead_number: string
          recording_url: string | null
          status: Database['public']['Enums']['call_status'] | null
          tracker_id: string
          tracking_number: string
        }[]
        SetofOptions: {
          from: '*'
          to: 'messages'
          isOneToOne: false
          isSetofReturn: true
        }
      }
      me: {
        Args: Record<PropertyKey, never>
        Returns: {
          agency_id: string
          agency_name: string
          email: string
          user_id: string
        }[]
      }
      my_agency_id: { Args: Record<PropertyKey, never>; Returns: string }
      my_agency_staff: {
        Args: Record<PropertyKey, never>
        Returns: {
          email: string
          user_id: string
        }[]
      }
      recipient_summary: {
        Args: {
          r: Omit<
            Database['public']['Tables']['recipients']['Row'],
            Database['public']['Tables']['recipients']['ComputedFields']
          >
        }
        Returns: string
      }
      record_health: {
        Args: {
          p_checked_at: string
          p_connection_id: string
          p_findings: Json
        }
        Returns: undefined
      }
      record_setup_change: {
        Args: {
          about: string
          about_id: string
          after: Json
          agency: string
          at: string
          before: Json
          client: string
          field: string
          who: string
          who_email: string
        }
        Returns: undefined
      }
      refuse_setup_change: { Args: { reason: string }; Returns: undefined }
      tables_without_row_level_security: {
        Args: Record<PropertyKey, never>
        Returns: string[]
      }
      unassigned_messages: {
        Args: Record<PropertyKey, never>
        Returns: {
          agency_id: string
          at: string
          body: string | null
          company_id: string
          connection_id: string
          customer_name: string | null
          customer_number: string
          delivery_id: number
          direction: Database['public']['Enums']['direction']
          duration_seconds: number | null
          from_channel: Database['public']['Enums']['channel']
          id: string
          kind: Database['public']['Enums']['message_kind']
          lead_number: string
          recording_url: string | null
          status: Database['public']['Enums']['call_status'] | null
          tracker_id: string
          tracking_number: string
        }[]
        SetofOptions: {
          from: '*'
          to: 'messages'
          isOneToOne: false
          isSetofReturn: true
        }
      }
      user_id_by_email: { Args: { email: string }; Returns: string }
    }
    Enums: {
      call_status: 'answered' | 'missed'
      channel: 'webhook' | 'api'
      delivery_kind:
        | 'call.completed'
        | 'calls'
        | 'texts'
        | 'companies'
        | 'numbers'
        | 'recording'
      direction: 'inbound' | 'outbound'
      health_part:
        | 'reach'
        | 'api_key'
        | 'rate_limit'
        | 'scheduled_read'
        | 'recordings'
        | 'webhook'
        | 'refused'
      health_status: 'ok' | 'failing' | 'not_reached'
      message_kind: 'call' | 'text'
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, '__InternalSupabase'>

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, 'public'>]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema['Tables'] & DefaultSchema['Views'])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables'] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Views'])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables'] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Views'])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema['Tables'] &
        DefaultSchema['Views'])
    ? (DefaultSchema['Tables'] &
        DefaultSchema['Views'])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    keyof DefaultSchema['Tables'] | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables']
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables'][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema['Tables']
    ? DefaultSchema['Tables'][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    keyof DefaultSchema['Tables'] | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables']
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables'][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema['Tables']
    ? DefaultSchema['Tables'][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    keyof DefaultSchema['Enums'] | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions['schema']]['Enums']
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions['schema']]['Enums'][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema['Enums']
    ? DefaultSchema['Enums'][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema['CompositeTypes']
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions['schema']]['CompositeTypes']
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions['schema']]['CompositeTypes'][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema['CompositeTypes']
    ? DefaultSchema['CompositeTypes'][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  graphql_public: {
    Enums: {},
  },
  public: {
    Enums: {
      call_status: ['answered', 'missed'],
      channel: ['webhook', 'api'],
      delivery_kind: [
        'call.completed',
        'calls',
        'texts',
        'companies',
        'numbers',
        'recording',
      ],
      direction: ['inbound', 'outbound'],
      health_part: [
        'reach',
        'api_key',
        'rate_limit',
        'scheduled_read',
        'recordings',
        'webhook',
        'refused',
      ],
      health_status: ['ok', 'failing', 'not_reached'],
      message_kind: ['call', 'text'],
    },
  },
} as const
