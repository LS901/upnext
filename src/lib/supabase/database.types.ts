
export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[]

export type Database = {
  
  "graphql_public": {
          Tables: {
            [_ in never]: never
          }
          Views: {
            [_ in never]: never
          }
          Functions: {
            "graphql":
{ Args: { "extensions"?: Json,"operationName"?: string,"query"?: string,"variables"?: Json }; Returns: Json
                           }
          }
          Enums: {
            [_ in never]: never
          }
          CompositeTypes: {
            [_ in never]: never
          }
        },"public": {
          Tables: {
            "book_exclusions": {
                  Row: {
                    "created_at": string,"item_id": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"item_id": string,"user_id"?: string
                  }
                  Update: {
                    "created_at"?: string,"item_id"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "book_exclusions_item_id_fkey"
      columns: ["item_id"]
isOneToOne: false
      referencedRelation: "items"
      referencedColumns: ["id"]
    }
                  ]
                },"book_series": {
                  Row: {
                    "created_at": string,"id": string,"is_completed": boolean | null,"name": string,"primary_books_count": number | null,"provider": Database["public"]['Enums']["provider"],"provider_id": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"id"?: string,"is_completed"?: boolean | null,"name": string,"primary_books_count"?: number | null,"provider": Database["public"]['Enums']["provider"],"provider_id": string,"updated_at"?: string
                  }
                  Update: {
                    "created_at"?: string,"id"?: string,"is_completed"?: boolean | null,"name"?: string,"primary_books_count"?: number | null,"provider"?: Database["public"]['Enums']["provider"],"provider_id"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    
                  ]
                },"dismissed_suggestions": {
                  Row: {
                    "created_at": string,"media_type": Database["public"]['Enums']["media_type"],"provider": Database["public"]['Enums']["provider"],"provider_id": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"media_type": Database["public"]['Enums']["media_type"],"provider": Database["public"]['Enums']["provider"],"provider_id": string,"user_id"?: string
                  }
                  Update: {
                    "created_at"?: string,"media_type"?: Database["public"]['Enums']["media_type"],"provider"?: Database["public"]['Enums']["provider"],"provider_id"?: string,"user_id"?: string
                  }
                  Relationships: [
                    
                  ]
                },"entry_notes": {
                  Row: {
                    "body": string,"entry_id": string,"updated_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "body": string,"entry_id": string,"updated_at"?: string,"user_id"?: string
                  }
                  Update: {
                    "body"?: string,"entry_id"?: string,"updated_at"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "entry_notes_entry_id_user_id_fkey"
      columns: ["entry_id","user_id"]
isOneToOne: false
      referencedRelation: "library_entries"
      referencedColumns: ["id","user_id"]
    }
                  ]
                },"items": {
                  Row: {
                    "audio_minutes": number | null,"created_at": string,"genres": (string)[],"has_audiobook": boolean | null,"id": string,"image_ref": string | null,"length_note": string | null,"media_type": Database["public"]['Enums']["media_type"],"narrators": string | null,"overview": string | null,"owner_id": string | null,"page_count": number | null,"provider": Database["public"]['Enums']["provider"],"provider_data_purged_at": string | null,"provider_id": string,"refresh_attempted_at": string | null,"refreshed_at": string,"release_date": string | null,"runtime_minutes": number | null,"score": number | null,"score_count": number | null,"series_id": string | null,"series_position": number | null,"series_position_label": string | null,"title": string,"ttb_completely_s": number | null,"ttb_count": number | null,"ttb_hastily_s": number | null,"ttb_normally_s": number | null,"updated_at": string,"watch_providers": Json | null
                  }
                  ComputedFields: never
                  Insert: {
                    "audio_minutes"?: number | null,"created_at"?: string,"genres"?: (string)[],"has_audiobook"?: boolean | null,"id"?: string,"image_ref"?: string | null,"length_note"?: string | null,"media_type": Database["public"]['Enums']["media_type"],"narrators"?: string | null,"overview"?: string | null,"owner_id"?: string | null,"page_count"?: number | null,"provider": Database["public"]['Enums']["provider"],"provider_data_purged_at"?: string | null,"provider_id": string,"refresh_attempted_at"?: string | null,"refreshed_at"?: string,"release_date"?: string | null,"runtime_minutes"?: number | null,"score"?: number | null,"score_count"?: number | null,"series_id"?: string | null,"series_position"?: number | null,"series_position_label"?: string | null,"title": string,"ttb_completely_s"?: number | null,"ttb_count"?: number | null,"ttb_hastily_s"?: number | null,"ttb_normally_s"?: number | null,"updated_at"?: string,"watch_providers"?: Json | null
                  }
                  Update: {
                    "audio_minutes"?: number | null,"created_at"?: string,"genres"?: (string)[],"has_audiobook"?: boolean | null,"id"?: string,"image_ref"?: string | null,"length_note"?: string | null,"media_type"?: Database["public"]['Enums']["media_type"],"narrators"?: string | null,"overview"?: string | null,"owner_id"?: string | null,"page_count"?: number | null,"provider"?: Database["public"]['Enums']["provider"],"provider_data_purged_at"?: string | null,"provider_id"?: string,"refresh_attempted_at"?: string | null,"refreshed_at"?: string,"release_date"?: string | null,"runtime_minutes"?: number | null,"score"?: number | null,"score_count"?: number | null,"series_id"?: string | null,"series_position"?: number | null,"series_position_label"?: string | null,"title"?: string,"ttb_completely_s"?: number | null,"ttb_count"?: number | null,"ttb_hastily_s"?: number | null,"ttb_normally_s"?: number | null,"updated_at"?: string,"watch_providers"?: Json | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "items_series_id_fkey"
      columns: ["series_id"]
isOneToOne: false
      referencedRelation: "book_series"
      referencedColumns: ["id"]
    }
                  ]
                },"library_entries": {
                  Row: {
                    "book_version": Database["public"]['Enums']["book_version"] | null,"created_at": string,"finished_at": string | null,"id": string,"item_id": string | null,"item_media_type": Database["public"]['Enums']["media_type"] | null,"play_count": number,"season_id": string | null,"started_at": string | null,"status": Database["public"]['Enums']["entry_status"],"up_next_position": number | null,"updated_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "book_version"?: Database["public"]['Enums']["book_version"] | null,"created_at"?: string,"finished_at"?: string | null,"id"?: string,"item_id"?: string | null,"item_media_type"?: Database["public"]['Enums']["media_type"] | null,"play_count"?: number,"season_id"?: string | null,"started_at"?: string | null,"status"?: Database["public"]['Enums']["entry_status"],"up_next_position"?: number | null,"updated_at"?: string,"user_id"?: string
                  }
                  Update: {
                    "book_version"?: Database["public"]['Enums']["book_version"] | null,"created_at"?: string,"finished_at"?: string | null,"id"?: string,"item_id"?: string | null,"item_media_type"?: Database["public"]['Enums']["media_type"] | null,"play_count"?: number,"season_id"?: string | null,"started_at"?: string | null,"status"?: Database["public"]['Enums']["entry_status"],"up_next_position"?: number | null,"updated_at"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "library_entries_item_id_item_media_type_fkey"
      columns: ["item_id","item_media_type"]
isOneToOne: false
      referencedRelation: "items"
      referencedColumns: ["id","media_type"]
    },{
      foreignKeyName: "library_entries_season_id_fkey"
      columns: ["season_id"]
isOneToOne: false
      referencedRelation: "seasons"
      referencedColumns: ["id"]
    }
                  ]
                },"list_entries": {
                  Row: {
                    "created_at": string,"entry_id": string,"list_id": string,"position": number
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"entry_id": string,"list_id": string,"position": number
                  }
                  Update: {
                    "created_at"?: string,"entry_id"?: string,"list_id"?: string,"position"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "list_entries_entry_id_fkey"
      columns: ["entry_id"]
isOneToOne: false
      referencedRelation: "library_entries"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "list_entries_list_id_fkey"
      columns: ["list_id"]
isOneToOne: false
      referencedRelation: "lists"
      referencedColumns: ["id"]
    }
                  ]
                },"lists": {
                  Row: {
                    "created_at": string,"id": string,"is_private": boolean,"name": string,"updated_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"id"?: string,"is_private"?: boolean,"name": string,"updated_at"?: string,"user_id"?: string
                  }
                  Update: {
                    "created_at"?: string,"id"?: string,"is_private"?: boolean,"name"?: string,"updated_at"?: string,"user_id"?: string
                  }
                  Relationships: [
                    
                  ]
                },"profiles": {
                  Row: {
                    "created_at": string,"id": string,"library_private": boolean,"username": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"id": string,"library_private"?: boolean,"username": string
                  }
                  Update: {
                    "created_at"?: string,"id"?: string,"library_private"?: boolean,"username"?: string
                  }
                  Relationships: [
                    
                  ]
                },"progress_exclusions": {
                  Row: {
                    "created_at": string,"season_id": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"season_id": string,"user_id"?: string
                  }
                  Update: {
                    "created_at"?: string,"season_id"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "progress_exclusions_season_id_fkey"
      columns: ["season_id"]
isOneToOne: false
      referencedRelation: "seasons"
      referencedColumns: ["id"]
    }
                  ]
                },"seasons": {
                  Row: {
                    "air_date": string | null,"episode_count": number | null,"id": string,"overview": string | null,"runtime_minutes": number | null,"season_number": number,"show_id": string,"show_media_type": Database["public"]['Enums']["media_type"],"title": string | null,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "air_date"?: string | null,"episode_count"?: number | null,"id"?: string,"overview"?: string | null,"runtime_minutes"?: number | null,"season_number": number,"show_id": string,"show_media_type"?: Database["public"]['Enums']["media_type"],"title"?: string | null,"updated_at"?: string
                  }
                  Update: {
                    "air_date"?: string | null,"episode_count"?: number | null,"id"?: string,"overview"?: string | null,"runtime_minutes"?: number | null,"season_number"?: number,"show_id"?: string,"show_media_type"?: Database["public"]['Enums']["media_type"],"title"?: string | null,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "seasons_show_id_show_media_type_fkey"
      columns: ["show_id","show_media_type"]
isOneToOne: false
      referencedRelation: "items"
      referencedColumns: ["id","media_type"]
    }
                  ]
                },"user_genre_pins": {
                  Row: {
                    "created_at": string,"genre": string,"media_type": Database["public"]['Enums']["media_type"],"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"genre": string,"media_type": Database["public"]['Enums']["media_type"],"user_id"?: string
                  }
                  Update: {
                    "created_at"?: string,"genre"?: string,"media_type"?: Database["public"]['Enums']["media_type"],"user_id"?: string
                  }
                  Relationships: [
                    
                  ]
                },"user_watch_services": {
                  Row: {
                    "provider_ids": (number)[],"region": string,"updated_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "provider_ids"?: (number)[],"region"?: string,"updated_at"?: string,"user_id"?: string
                  }
                  Update: {
                    "provider_ids"?: (number)[],"region"?: string,"updated_at"?: string,"user_id"?: string
                  }
                  Relationships: [
                    
                  ]
                },"youtube_playlists": {
                  Row: {
                    "playlist_id": string,"synced_at": string | null,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "playlist_id": string,"synced_at"?: string | null,"user_id"?: string
                  }
                  Update: {
                    "playlist_id"?: string,"synced_at"?: string | null,"user_id"?: string
                  }
                  Relationships: [
                    
                  ]
                },"youtube_synced_videos": {
                  Row: {
                    "created_at": string,"user_id": string,"video_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"user_id"?: string,"video_id": string
                  }
                  Update: {
                    "created_at"?: string,"user_id"?: string,"video_id"?: string
                  }
                  Relationships: [
                    
                  ]
                }
          }
          Views: {
            [_ in never]: never
          }
          Functions: {
            "backfill_up_next":
{ Args: Record<PropertyKey, never>; Returns: number
                           },
"retag_manual_item":
{ Args: { "p_item_id": string,"p_media_type": Database["public"]['Enums']["media_type"] }; Returns: undefined
                           },
"set_up_next_order":
{ Args: { "entry_ids": (string)[] }; Returns: number
                           }
          }
          Enums: {
            "book_version": "print"|"audio","entry_status": "backlog"|"in_progress"|"finished"|"paused"|"dropped","media_type": "movie"|"show"|"game"|"book"|"other","provider": "tmdb"|"igdb"|"hardcover"|"manual"
          }
          CompositeTypes: {
            [_ in never]: never
          }
        }
}

type DatabaseWithoutInternals = Omit<Database, '__InternalSupabase'>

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
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
  ? (DefaultSchema["Tables"] & DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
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
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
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
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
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
    : never = never
> = DefaultSchemaEnumNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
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
    : never = never
> = PublicCompositeTypeNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
  ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
  : never

export const Constants = {
  "graphql_public": {
          Enums: {
            
          }
        },"public": {
          Enums: {
            "book_version": ["print", "audio"],"entry_status": ["backlog", "in_progress", "finished", "paused", "dropped"],"media_type": ["movie", "show", "game", "book", "other"],"provider": ["tmdb", "igdb", "hardcover", "manual"]
          }
        }
} as const
