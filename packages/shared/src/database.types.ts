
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
            "contact_requests": {
                  Row: {
                    "answer": string | null,"created_at": string,"decided_at": string | null,"id": string,"message": string,"report_id": string,"report_snapshot": Json | null,"requester_id": string,"status": Database["public"]['Enums']["contact_request_status"]
                  }
                  ComputedFields: never
                  Insert: {
                    "answer"?: string | null,"created_at"?: string,"decided_at"?: string | null,"id"?: string,"message": string,"report_id": string,"report_snapshot"?: Json | null,"requester_id"?: string,"status"?: Database["public"]['Enums']["contact_request_status"]
                  }
                  Update: {
                    "answer"?: string | null,"created_at"?: string,"decided_at"?: string | null,"id"?: string,"message"?: string,"report_id"?: string,"report_snapshot"?: Json | null,"requester_id"?: string,"status"?: Database["public"]['Enums']["contact_request_status"]
                  }
                  Relationships: [
                    {
      foreignKeyName: "contact_requests_report_id_fkey"
      columns: ["report_id"]
isOneToOne: false
      referencedRelation: "reports"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "contact_requests_requester_id_fkey"
      columns: ["requester_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"devices": {
                  Row: {
                    "created_at": string,"expo_push_token": string,"id": string,"platform": Database["public"]['Enums']["device_platform"],"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"expo_push_token": string,"id"?: string,"platform": Database["public"]['Enums']["device_platform"],"user_id": string
                  }
                  Update: {
                    "created_at"?: string,"expo_push_token"?: string,"id"?: string,"platform"?: Database["public"]['Enums']["device_platform"],"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "devices_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"flags": {
                  Row: {
                    "created_at": string,"id": string,"reason": string,"reporter_id": string | null,"reviewed_at": string | null,"target_author_id": string,"target_id": string,"target_snapshot": NonNullable<Json>,"target_type": Database["public"]['Enums']["flag_target"]
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"id"?: string,"reason": string,"reporter_id"?: string | null,"reviewed_at"?: string | null,"target_author_id": string,"target_id": string,"target_snapshot": NonNullable<Json>,"target_type": Database["public"]['Enums']["flag_target"]
                  }
                  Update: {
                    "created_at"?: string,"id"?: string,"reason"?: string,"reporter_id"?: string | null,"reviewed_at"?: string | null,"target_author_id"?: string,"target_id"?: string,"target_snapshot"?: NonNullable<Json>,"target_type"?: Database["public"]['Enums']["flag_target"]
                  }
                  Relationships: [
                    {
      foreignKeyName: "flags_reporter_id_fkey"
      columns: ["reporter_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"matches": {
                  Row: {
                    "created_at": string,"decided_at": string | null,"decided_by": string | null,"id": string,"lost_report_id": string,"other_report_id": string,"score": number,"status": Database["public"]['Enums']["match_status"]
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"decided_at"?: string | null,"decided_by"?: string | null,"id"?: string,"lost_report_id": string,"other_report_id": string,"score": number,"status"?: Database["public"]['Enums']["match_status"]
                  }
                  Update: {
                    "created_at"?: string,"decided_at"?: string | null,"decided_by"?: string | null,"id"?: string,"lost_report_id"?: string,"other_report_id"?: string,"score"?: number,"status"?: Database["public"]['Enums']["match_status"]
                  }
                  Relationships: [
                    {
      foreignKeyName: "matches_decided_by_fkey"
      columns: ["decided_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "matches_lost_report_id_fkey"
      columns: ["lost_report_id"]
isOneToOne: false
      referencedRelation: "reports"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "matches_other_report_id_fkey"
      columns: ["other_report_id"]
isOneToOne: false
      referencedRelation: "reports"
      referencedColumns: ["id"]
    }
                  ]
                },"profiles": {
                  Row: {
                    "created_at": string,"display_name": string | null,"id": string,"whatsapp": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"display_name"?: string | null,"id": string,"whatsapp"?: string | null
                  }
                  Update: {
                    "created_at"?: string,"display_name"?: string | null,"id"?: string,"whatsapp"?: string | null
                  }
                  Relationships: [
                    
                  ]
                },"report_attributes": {
                  Row: {
                    "breed_guess": string | null,"colors": (Database["public"]['Enums']["dog_color"])[],"has_collar": boolean | null,"report_id": string,"sex": Database["public"]['Enums']["dog_sex"],"size": Database["public"]['Enums']["dog_size"] | null
                  }
                  ComputedFields: never
                  Insert: {
                    "breed_guess"?: string | null,"colors"?: (Database["public"]['Enums']["dog_color"])[],"has_collar"?: boolean | null,"report_id": string,"sex"?: Database["public"]['Enums']["dog_sex"],"size"?: Database["public"]['Enums']["dog_size"] | null
                  }
                  Update: {
                    "breed_guess"?: string | null,"colors"?: (Database["public"]['Enums']["dog_color"])[],"has_collar"?: boolean | null,"report_id"?: string,"sex"?: Database["public"]['Enums']["dog_sex"],"size"?: Database["public"]['Enums']["dog_size"] | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "report_attributes_report_id_fkey"
      columns: ["report_id"]
isOneToOne: true
      referencedRelation: "reports"
      referencedColumns: ["id"]
    }
                  ]
                },"report_photos": {
                  Row: {
                    "attempts": number,"bbox": (number)[] | null,"created_at": string,"embedding": string | null,"id": string,"model_version": string | null,"next_attempt_at": string,"position": number,"process_status": Database["public"]['Enums']["process_status"],"public_path": string | null,"quality": number | null,"report_id": string,"storage_path": string
                  }
                  ComputedFields: never
                  Insert: {
                    "attempts"?: number,"bbox"?: (number)[] | null,"created_at"?: string,"embedding"?: string | null,"id"?: string,"model_version"?: string | null,"next_attempt_at"?: string,"position": number,"process_status"?: Database["public"]['Enums']["process_status"],"public_path"?: string | null,"quality"?: number | null,"report_id": string,"storage_path": string
                  }
                  Update: {
                    "attempts"?: number,"bbox"?: (number)[] | null,"created_at"?: string,"embedding"?: string | null,"id"?: string,"model_version"?: string | null,"next_attempt_at"?: string,"position"?: number,"process_status"?: Database["public"]['Enums']["process_status"],"public_path"?: string | null,"quality"?: number | null,"report_id"?: string,"storage_path"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "report_photos_report_id_fkey"
      columns: ["report_id"]
isOneToOne: false
      referencedRelation: "reports"
      referencedColumns: ["id"]
    }
                  ]
                },"reports": {
                  Row: {
                    "author_id": string,"client_ref": string | null,"closed_at": string | null,"created_at": string,"deleted_at": string | null,"description": string | null,"hidden_at": string | null,"hidden_reason": string | null,"id": string,"kind": Database["public"]['Enums']["report_kind"],"location": unknown,"name": string | null,"public_after": string,"public_location": unknown,"restored_at": string | null,"seen_at": string,"status": Database["public"]['Enums']["report_status"],"verification_question": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "author_id"?: string,"client_ref"?: string | null,"closed_at"?: string | null,"created_at"?: string,"deleted_at"?: string | null,"description"?: string | null,"hidden_at"?: string | null,"hidden_reason"?: string | null,"id"?: string,"kind": Database["public"]['Enums']["report_kind"],"location": unknown,"name"?: string | null,"public_after"?: string,"public_location"?: never,"restored_at"?: string | null,"seen_at": string,"status"?: Database["public"]['Enums']["report_status"],"verification_question"?: string | null
                  }
                  Update: {
                    "author_id"?: string,"client_ref"?: string | null,"closed_at"?: string | null,"created_at"?: string,"deleted_at"?: string | null,"description"?: string | null,"hidden_at"?: string | null,"hidden_reason"?: string | null,"id"?: string,"kind"?: Database["public"]['Enums']["report_kind"],"location"?: unknown,"name"?: string | null,"public_after"?: string,"public_location"?: never,"restored_at"?: string | null,"seen_at"?: string,"status"?: Database["public"]['Enums']["report_status"],"verification_question"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "reports_author_id_fkey"
      columns: ["author_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"storage_deletions": {
                  Row: {
                    "created_at": string,"id": string,"public_path": string | null,"storage_path": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"id"?: string,"public_path"?: string | null,"storage_path"?: string | null
                  }
                  Update: {
                    "created_at"?: string,"id"?: string,"public_path"?: string | null,"storage_path"?: string | null
                  }
                  Relationships: [
                    
                  ]
                },"zone_subscriptions": {
                  Row: {
                    "center": unknown,"created_at": string,"daily_cap": number,"radius_m": number,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "center": unknown,"created_at"?: string,"daily_cap"?: number,"radius_m"?: number,"user_id": string
                  }
                  Update: {
                    "center"?: unknown,"created_at"?: string,"daily_cap"?: number,"radius_m"?: number,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "zone_subscriptions_user_id_fkey"
      columns: ["user_id"]
isOneToOne: true
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                }
          }
          Views: {
            [_ in never]: never
          }
          Functions: {
            "claim_photos":
{ Args: { "n": number }; Returns: {
              "attempts": number,"id": string,"storage_path": string
            }[]
                           },
"complete_photo":
{ Args: { "bbox": (number)[],"embedding": string,"model_version": string,"photo_id": string,"public_path": string }; Returns: boolean
                           },
"contact_whatsapp":
{ Args: { "request_id": string }; Returns: string
                           },
"decide_match":
{ Args: { "is_same"?: boolean,"match_id": string }; Returns: boolean
                           },
"delete_account":
{ Args: Record<PropertyKey, never>; Returns: undefined
                           },
"get_report":
{ Args: { "id": string }; Returns: {
              "breed_guess": string,"colors": (Database["public"]['Enums']["dog_color"])[],"description": string,"has_collar": boolean,"id": string,"kind": Database["public"]['Enums']["report_kind"],"lat": number,"lng": number,"name": string,"photo_paths": (string)[],"published_at": string,"seen_at": string,"sex": Database["public"]['Enums']["dog_sex"],"size": Database["public"]['Enums']["dog_size"],"verification_question": string
            }[]
                           },
"publish_report":
{ Args: { "breed_guess"?: string,"client_ref": string,"colors"?: (Database["public"]['Enums']["dog_color"])[],"description"?: string,"has_collar"?: boolean,"kind": Database["public"]['Enums']["report_kind"],"lat": number,"lng": number,"name"?: string,"photo_paths": (string)[],"seen_at": string,"sex"?: Database["public"]['Enums']["dog_sex"],"size"?: Database["public"]['Enums']["dog_size"],"verification_question"?: string }; Returns: string
                           },
"report_matches":
{ Args: { "report_id": string }; Returns: {
              "breed_guess": string,"colors": (Database["public"]['Enums']["dog_color"])[],"description": string,"distance_m": number,"has_collar": boolean,"id": string,"kind": Database["public"]['Enums']["report_kind"],"lat": number,"lng": number,"match_id": string,"match_status": Database["public"]['Enums']["match_status"],"name": string,"photo_paths": (string)[],"published_at": string,"seen_at": string,"sex": Database["public"]['Enums']["dog_sex"],"similarity": string,"size": Database["public"]['Enums']["dog_size"],"verification_question": string
            }[]
                           },
"respond_contact_request":
{ Args: { "accept": boolean,"request_id": string }; Returns: boolean
                           },
"search_reports":
{ Args: { "center_lat": number,"center_lng": number,"kinds"?: (Database["public"]['Enums']["report_kind"])[],"max"?: number,"radius_m": number,"seen_since"?: string,"skip"?: number }; Returns: {
              "breed_guess": string,"colors": (Database["public"]['Enums']["dog_color"])[],"description": string,"distance_m": number,"has_collar": boolean,"id": string,"kind": Database["public"]['Enums']["report_kind"],"lat": number,"lng": number,"name": string,"photo_path": string,"published_at": string,"seen_at": string,"sex": Database["public"]['Enums']["dog_sex"],"size": Database["public"]['Enums']["dog_size"],"verification_question": string
            }[]
                           },
"storage_cleanup":
{ Args: Record<PropertyKey, never>; Returns: {
              "bucket_id": string,"name": string
            }[]
                           }
          }
          Enums: {
            "contact_request_status": "pending"|"accepted"|"declined","device_platform": "ios"|"android","dog_color": "black"|"white"|"brown"|"tan"|"gray"|"cream"|"reddish"|"brindle","dog_sex": "male"|"female"|"unknown","dog_size": "small"|"medium"|"large","flag_target": "report"|"contact_request","match_status": "suggested"|"confirmed"|"rejected","process_status": "pending"|"done"|"failed"|"rejected","report_kind": "lost"|"sighted"|"sheltered"|"community","report_status": "active"|"reunited"|"closed"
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
            "contact_request_status": ["pending", "accepted", "declined"],"device_platform": ["ios", "android"],"dog_color": ["black", "white", "brown", "tan", "gray", "cream", "reddish", "brindle"],"dog_sex": ["male", "female", "unknown"],"dog_size": ["small", "medium", "large"],"flag_target": ["report", "contact_request"],"match_status": ["suggested", "confirmed", "rejected"],"process_status": ["pending", "done", "failed", "rejected"],"report_kind": ["lost", "sighted", "sheltered", "community"],"report_status": ["active", "reunited", "closed"]
          }
        }
} as const
