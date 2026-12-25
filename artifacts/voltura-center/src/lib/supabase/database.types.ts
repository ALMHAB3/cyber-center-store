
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
            "annual_goals": {
                  Row: {
                    "created_at": string,"orders_target": number,"profit_target": number,"revenue_target": number,"updated_at": string,"year": number
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"orders_target"?: number,"profit_target"?: number,"revenue_target"?: number,"updated_at"?: string,"year": number
                  }
                  Update: {
                    "created_at"?: string,"orders_target"?: number,"profit_target"?: number,"revenue_target"?: number,"updated_at"?: string,"year"?: number
                  }
                  Relationships: []
                },
            "accounting_audit_log": {
                  Row: {
                    "action": string,"actor_id": string | null,"actor_name": string | null,"created_at": string,"entity_id": string,"entity_type": string,"id": number,"metadata": Json,"new_data": Json | null,"old_data": Json | null,"summary": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "action": string,"actor_id"?: string | null,"actor_name"?: string | null,"created_at"?: string,"entity_id": string,"entity_type": string,"id"?: never,"metadata"?: Json,"new_data"?: Json | null,"old_data"?: Json | null,"summary"?: string | null
                  }
                  Update: {
                    "action"?: string,"actor_id"?: string | null,"actor_name"?: string | null,"created_at"?: string,"entity_id"?: string,"entity_type"?: string,"id"?: never,"metadata"?: Json,"new_data"?: Json | null,"old_data"?: Json | null,"summary"?: string | null
                  }
                  Relationships: []
                },
            "accounting_expense_payments": {
                  Row: {
                    "amount_lyd": number,"bank_name": string | null,"created_at": string,"created_by": string | null,"expense_id": number,"id": number,"notes": string | null,"paid_on": string,"payment_method": Database["public"]['Enums']["payment_method"],"treasury_account_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "amount_lyd": number,"bank_name"?: string | null,"created_at"?: string,"created_by"?: string | null,"expense_id": number,"id"?: never,"notes"?: string | null,"paid_on": string,"payment_method": Database["public"]['Enums']["payment_method"],"treasury_account_id"?: string | null
                  }
                  Update: {
                    "amount_lyd"?: number,"bank_name"?: string | null,"created_at"?: string,"created_by"?: string | null,"expense_id"?: number,"id"?: never,"notes"?: string | null,"paid_on"?: string,"payment_method"?: Database["public"]['Enums']["payment_method"],"treasury_account_id"?: string | null
                  }
                  Relationships: []
                },
            "accounting_external_income": {
                  Row: {
                    "amount_lyd": number,"amount_original": number,"bank_name": string | null,"category": string,"created_at": string,"created_by": string | null,"currency": string,"description": string,"exchange_rate_lyd": number,"id": number,"payment_method": Database["public"]['Enums']["payment_method"],"received_on": string,"treasury_account_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "amount_lyd": number,"amount_original": number,"bank_name"?: string | null,"category": string,"created_at"?: string,"created_by"?: string | null,"currency": string,"description": string,"exchange_rate_lyd": number,"id"?: never,"payment_method": Database["public"]['Enums']["payment_method"],"received_on": string,"treasury_account_id"?: string | null
                  }
                  Update: {
                    "amount_lyd"?: number,"amount_original"?: number,"bank_name"?: string | null,"category"?: string,"created_at"?: string,"created_by"?: string | null,"currency"?: string,"description"?: string,"exchange_rate_lyd"?: number,"id"?: never,"payment_method"?: Database["public"]['Enums']["payment_method"],"received_on"?: string,"treasury_account_id"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "accounting_external_income_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },
            "accounting_expense_templates": {
                  Row: {
                    "amount_lyd": number,"amount_original": number,"category": string,"created_at": string,"created_by": string | null,"currency": string,"day_of_month": number,"ends_on": string | null,"exchange_rate_lyd": number,"expense_type": Database["public"]['Enums']["accounting_expense_type"],"id": number,"is_active": boolean,"starts_on": string,"title": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "amount_lyd": number,"amount_original"?: number,"category": string,"created_at"?: string,"created_by"?: string | null,"currency"?: string,"day_of_month"?: number,"ends_on"?: string | null,"exchange_rate_lyd"?: number,"expense_type"?: Database["public"]['Enums']["accounting_expense_type"],"id"?: never,"is_active"?: boolean,"starts_on": string,"title": string,"updated_at"?: string
                  }
                  Update: {
                    "amount_lyd"?: number,"amount_original"?: number,"category"?: string,"created_at"?: string,"created_by"?: string | null,"currency"?: string,"day_of_month"?: number,"ends_on"?: string | null,"exchange_rate_lyd"?: number,"expense_type"?: Database["public"]['Enums']["accounting_expense_type"],"id"?: never,"is_active"?: boolean,"starts_on"?: string,"title"?: string,"updated_at"?: string
                  }
                  Relationships: []
                },
            "accounting_expenses": {
                  Row: {
                    "amount_lyd": number,"amount_original": number,"category": string,"created_at": string,"created_by": string | null,"currency": string,"description": string,"exchange_rate_lyd": number,"expense_type": Database["public"]['Enums']["accounting_expense_type"],"id": number,"incurred_on": string,"period_month": string | null,"template_id": number | null
                  }
                  ComputedFields: never
                  Insert: {
                    "amount_lyd": number,"amount_original"?: number,"category": string,"created_at"?: string,"created_by"?: string | null,"currency"?: string,"description": string,"exchange_rate_lyd"?: number,"expense_type"?: Database["public"]['Enums']["accounting_expense_type"],"id"?: never,"incurred_on": string,"period_month"?: string | null,"template_id"?: number | null
                  }
                  Update: {
                    "amount_lyd"?: number,"amount_original"?: number,"category"?: string,"created_at"?: string,"created_by"?: string | null,"currency"?: string,"description"?: string,"exchange_rate_lyd"?: number,"expense_type"?: Database["public"]['Enums']["accounting_expense_type"],"id"?: never,"incurred_on"?: string,"period_month"?: string | null,"template_id"?: number | null
                  }
                  Relationships: []
                },
            "accounting_opening_balances": {
                  Row: {
                    "as_of_date": string,"bank_lyd": number,"cash_lyd": number,"id": number,"other_liabilities_lyd": number,"receivables_lyd": number,"supplier_payables_lyd": number,"updated_at": string,"updated_by": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "as_of_date": string,"bank_lyd"?: number,"cash_lyd"?: number,"id"?: number,"other_liabilities_lyd"?: number,"receivables_lyd"?: number,"supplier_payables_lyd"?: number,"updated_at"?: string,"updated_by"?: string | null
                  }
                  Update: {
                    "as_of_date"?: string,"bank_lyd"?: number,"cash_lyd"?: number,"id"?: number,"other_liabilities_lyd"?: number,"receivables_lyd"?: number,"supplier_payables_lyd"?: number,"updated_at"?: string,"updated_by"?: string | null
                  }
                  Relationships: []
                },
            "accounting_suppliers": {
                  Row: {
                    "created_at": string,"email": string | null,"id": number,"is_active": boolean,"name": string,"notes": string | null,"phone": string | null,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"email"?: string | null,"id"?: never,"is_active"?: boolean,"name": string,"notes"?: string | null,"phone"?: string | null,"updated_at"?: string
                  }
                  Update: {
                    "created_at"?: string,"email"?: string | null,"id"?: never,"is_active"?: boolean,"name"?: string,"notes"?: string | null,"phone"?: string | null,"updated_at"?: string
                  }
                  Relationships: []
                },
            "treasury_accounts": {
                  Row: {
                    "currency": string,"id": string,"name": string,"opening_balance": number,"opening_on": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "currency": string,"id": string,"name": string,"opening_balance"?: number,"opening_on"?: string,"updated_at"?: string
                  }
                  Update: {
                    "currency"?: string,"id"?: string,"name"?: string,"opening_balance"?: number,"opening_on"?: string,"updated_at"?: string
                  }
                  Relationships: []
                },
            "treasury_transactions": {
                  Row: {
                    "account_id": string,"amount_lyd": number,"amount_original": number,"created_at": string,"created_by": string | null,"direction": string,"effective_on": string,"id": number,"notes": string | null,"source_ref": string,"source_type": string
                  }
                  ComputedFields: never
                  Insert: {
                    "account_id": string,"amount_lyd": number,"amount_original": number,"created_at"?: string,"created_by"?: string | null,"direction": string,"effective_on": string,"id"?: never,"notes"?: string | null,"source_ref": string,"source_type": string
                  }
                  Update: {
                    "account_id"?: string,"amount_lyd"?: number,"amount_original"?: number,"created_at"?: string,"created_by"?: string | null,"direction"?: string,"effective_on"?: string,"id"?: never,"notes"?: string | null,"source_ref"?: string,"source_type"?: string
                  }
                  Relationships: []
                },
            "manual_sales": {
                  Row: {
                    "account_id": string,"created_at": string,"created_by": string | null,"currency": string,"customer_city": string | null,"customer_name": string | null,"customer_phone": string | null,"exchange_rate_lyd": number,"id": string,"idempotency_key": string,"payment_method": Database["public"]['Enums']["payment_method"] | null,"sale_date": string,"source": string,"source_name": string | null,"total_lyd": number,"total_original": number
                  }
                  ComputedFields: never
                  Insert: {
                    "account_id": string,"created_at"?: string,"created_by"?: string | null,"currency": string,"customer_city"?: string | null,"customer_name"?: string | null,"customer_phone"?: string | null,"exchange_rate_lyd": number,"id"?: string,"idempotency_key": string,"payment_method"?: Database["public"]['Enums']["payment_method"],"sale_date": string,"source": string,"source_name"?: string | null,"total_lyd": number,"total_original": number
                  }
                  Update: {
                    "account_id"?: string,"created_at"?: string,"created_by"?: string | null,"currency"?: string,"customer_city"?: string | null,"customer_name"?: string | null,"customer_phone"?: string | null,"exchange_rate_lyd"?: number,"id"?: string,"idempotency_key"?: string,"payment_method"?: Database["public"]['Enums']["payment_method"],"sale_date"?: string,"source"?: string,"source_name"?: string | null,"total_lyd"?: number,"total_original"?: number
                  }
                  Relationships: []
                },
            "manual_sale_items": {
                  Row: {
                    "cost_total_lyd": number,"id": number,"line_total": number,"product_id": number,"product_name": string,"quantity": number,"sale_id": string,"sku": string | null,"unit_cost_lyd": number,"unit_price": number,"variant_id": number | null,"variant_name": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "cost_total_lyd"?: number,"id"?: never,"line_total": number,"product_id": number,"product_name": string,"quantity": number,"sale_id": string,"sku"?: string | null,"unit_cost_lyd"?: number,"unit_price": number,"variant_id"?: number | null,"variant_name"?: string | null
                  }
                  Update: {
                    "cost_total_lyd"?: number,"id"?: never,"line_total"?: number,"product_id"?: number,"product_name"?: string,"quantity"?: number,"sale_id"?: string,"sku"?: string | null,"unit_cost_lyd"?: number,"unit_price"?: number,"variant_id"?: number | null,"variant_name"?: string | null
                  }
                  Relationships: []
                },
            "warranty_serials": {
                  Row: {
                    "created_at": string,"id": number,"manual_sale_item_id": number | null,"order_item_id": number | null,"product_id": number,"serial_number": string,"status": string,"updated_at": string,"variant_id": number | null,"warranty_expires_on": string | null,"warranty_months": number
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"id"?: never,"manual_sale_item_id"?: number | null,"order_item_id"?: number | null,"product_id": number,"serial_number": string,"status"?: string,"updated_at"?: string,"variant_id"?: number | null,"warranty_expires_on"?: string | null,"warranty_months"?: number
                  }
                  Update: {
                    "created_at"?: string,"id"?: never,"manual_sale_item_id"?: number | null,"order_item_id"?: number | null,"product_id"?: number,"serial_number"?: string,"status"?: string,"updated_at"?: string,"variant_id"?: number | null,"warranty_expires_on"?: string | null,"warranty_months"?: number
                  }
                  Relationships: []
                },
            "warranty_invoices": {
                  Row: {
                    "created_at": string,"currency": string,"customer_city": string,"customer_name": string,"customer_phone": string,"id": string,"invoice_number": string,"manual_sale_id": string | null,"order_id": string | null,"sale_date": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"currency": string,"customer_city": string,"customer_name": string,"customer_phone": string,"id"?: string,"invoice_number"?: string,"manual_sale_id"?: string | null,"order_id"?: string | null,"sale_date": string
                  }
                  Update: {
                    "created_at"?: string,"currency"?: string,"customer_city"?: string,"customer_name"?: string,"customer_phone"?: string,"id"?: string,"invoice_number"?: string,"manual_sale_id"?: string | null,"order_id"?: string | null,"sale_date"?: string
                  }
                  Relationships: []
                },
            "warranty_invoice_items": {
                  Row: {
                    "id": number,"invoice_id": string,"product_id": number | null,"product_name": string,"serial_id": number,"serial_number": string,"sku": string | null,"variant_id": number | null,"variant_name": string | null,"warranty_expires_on": string | null,"warranty_months": number
                  }
                  ComputedFields: never
                  Insert: {
                    "id"?: never,"invoice_id": string,"product_id"?: number | null,"product_name": string,"serial_id": number,"serial_number": string,"sku"?: string | null,"variant_id"?: number | null,"variant_name"?: string | null,"warranty_expires_on"?: string | null,"warranty_months": number
                  }
                  Update: {
                    "id"?: never,"invoice_id"?: string,"product_id"?: number | null,"product_name"?: string,"serial_id"?: number,"serial_number"?: string,"sku"?: string | null,"variant_id"?: number | null,"variant_name"?: string | null,"warranty_expires_on"?: string | null,"warranty_months"?: number
                  }
                  Relationships: []
                },
            "addresses": {
                  Row: {
                    "city_id": number,"created_at": string,"details": string,"id": number,"is_default": boolean,"label": string,"phone": string,"recipient_name": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "city_id": number,"created_at"?: string,"details": string,"id"?: never,"is_default"?: boolean,"label"?: string,"phone": string,"recipient_name": string,"user_id": string
                  }
                  Update: {
                    "city_id"?: number,"created_at"?: string,"details"?: string,"id"?: never,"is_default"?: boolean,"label"?: string,"phone"?: string,"recipient_name"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "addresses_city_id_fkey"
      columns: ["city_id"]
isOneToOne: false
      referencedRelation: "cities"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "addresses_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"banners": {
                  Row: {
                    "button_label": string | null,"created_at": string,"id": number,"image_path": string,"is_active": boolean,"link_url": string | null,"sort_order": number,"subtitle": string | null,"title": string
                  }
                  ComputedFields: never
                  Insert: {
                    "button_label"?: string | null,"created_at"?: string,"id"?: never,"image_path": string,"is_active"?: boolean,"link_url"?: string | null,"sort_order"?: number,"subtitle"?: string | null,"title": string
                  }
                  Update: {
                    "button_label"?: string | null,"created_at"?: string,"id"?: never,"image_path"?: string,"is_active"?: boolean,"link_url"?: string | null,"sort_order"?: number,"subtitle"?: string | null,"title"?: string
                  }
                  Relationships: [
                    
                  ]
                },"brands": {
                  Row: {
                    "created_at": string,"id": number,"is_active": boolean,"logo_path": string | null,"name": string,"slug": string,"sort_order": number
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"id"?: never,"is_active"?: boolean,"logo_path"?: string | null,"name": string,"slug": string,"sort_order"?: number
                  }
                  Update: {
                    "created_at"?: string,"id"?: never,"is_active"?: boolean,"logo_path"?: string | null,"name"?: string,"slug"?: string,"sort_order"?: number
                  }
                  Relationships: [
                    
                  ]
                },"bundle_offer_items": {
                  Row: {
                    "bundle_id": number,"created_at": string,"id": number,"product_id": number,"quantity": number,"variant_id": number | null
                  }
                  ComputedFields: never
                  Insert: {
                    "bundle_id": number,"created_at"?: string,"id"?: never,"product_id": number,"quantity"?: number,"variant_id"?: number | null
                  }
                  Update: {
                    "bundle_id"?: number,"created_at"?: string,"id"?: never,"product_id"?: number,"quantity"?: number,"variant_id"?: number | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "bundle_offer_items_bundle_id_fkey"
      columns: ["bundle_id"]
isOneToOne: false
      referencedRelation: "bundle_offers"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "bundle_offer_items_product_id_fkey"
      columns: ["product_id"]
isOneToOne: false
      referencedRelation: "products"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "bundle_offer_items_variant_id_fkey"
      columns: ["variant_id"]
isOneToOne: false
      referencedRelation: "product_variants"
      referencedColumns: ["id"]
    }
                  ]
                },"bundle_offers": {
                  Row: {
                    "created_at": string,"created_by": string | null,"description": string | null,"ends_at": string | null,"id": number,"is_active": boolean,"name": string,"price_lyd": number,"price_usd": number,"starts_at": string | null,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"created_by"?: string | null,"description"?: string | null,"ends_at"?: string | null,"id"?: never,"is_active"?: boolean,"name": string,"price_lyd": number,"price_usd": number,"starts_at"?: string | null,"updated_at"?: string
                  }
                  Update: {
                    "created_at"?: string,"created_by"?: string | null,"description"?: string | null,"ends_at"?: string | null,"id"?: never,"is_active"?: boolean,"name"?: string,"price_lyd"?: number,"price_usd"?: number,"starts_at"?: string | null,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "bundle_offers_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"cart_items": {
                  Row: {
                    "cart_id": string,"created_at": string,"id": number,"product_id": number,"quantity": number,"variant_id": number | null
                  }
                  ComputedFields: never
                  Insert: {
                    "cart_id": string,"created_at"?: string,"id"?: never,"product_id": number,"quantity": number,"variant_id"?: number | null
                  }
                  Update: {
                    "cart_id"?: string,"created_at"?: string,"id"?: never,"product_id"?: number,"quantity"?: number,"variant_id"?: number | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "cart_items_cart_id_fkey"
      columns: ["cart_id"]
isOneToOne: false
      referencedRelation: "carts"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "cart_items_product_id_fkey"
      columns: ["product_id"]
isOneToOne: false
      referencedRelation: "products"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "cart_items_product_variant_fkey"
      columns: ["product_id","variant_id"]
isOneToOne: false
      referencedRelation: "product_variants"
      referencedColumns: ["product_id","id"]
    }
                  ]
                },"carts": {
                  Row: {
                    "id": string,"updated_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "id"?: string,"updated_at"?: string,"user_id": string
                  }
                  Update: {
                    "id"?: string,"updated_at"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "carts_user_id_fkey"
      columns: ["user_id"]
isOneToOne: true
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"categories": {
                  Row: {
                    "created_at": string,"description": string | null,"icon": string,"id": number,"image_path": string | null,"is_active": boolean,"name": string,"parent_id": number | null,"slug": string,"sort_order": number
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"description"?: string | null,"icon"?: string,"id"?: never,"image_path"?: string | null,"is_active"?: boolean,"name": string,"parent_id"?: number | null,"slug": string,"sort_order"?: number
                  }
                  Update: {
                    "created_at"?: string,"description"?: string | null,"icon"?: string,"id"?: never,"image_path"?: string | null,"is_active"?: boolean,"name"?: string,"parent_id"?: number | null,"slug"?: string,"sort_order"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "categories_parent_id_fkey"
      columns: ["parent_id"]
isOneToOne: false
      referencedRelation: "categories"
      referencedColumns: ["id"]
    }
                  ]
                },"cities": {
                  Row: {
                    "delivery_fee": number,"id": number,"is_active": boolean,"name": string,"region": string,"sort_order": number
                  }
                  ComputedFields: never
                  Insert: {
                    "delivery_fee"?: number,"id"?: never,"is_active"?: boolean,"name": string,"region"?: string,"sort_order"?: number
                  }
                  Update: {
                    "delivery_fee"?: number,"id"?: never,"is_active"?: boolean,"name"?: string,"region"?: string,"sort_order"?: number
                  }
                  Relationships: [
                    
                  ]
                },"coupons": {
                  Row: {
                    "code": string,"created_at": string,"expires_at": string | null,"id": number,"is_active": boolean,"max_discount": number | null,"min_subtotal": number,"starts_at": string | null,"type": Database["public"]['Enums']["coupon_type"],"usage_limit": number | null,"used_count": number,"value": number
                  }
                  ComputedFields: never
                  Insert: {
                    "code": string,"created_at"?: string,"expires_at"?: string | null,"id"?: never,"is_active"?: boolean,"max_discount"?: number | null,"min_subtotal"?: number,"starts_at"?: string | null,"type": Database["public"]['Enums']["coupon_type"],"usage_limit"?: number | null,"used_count"?: number,"value": number
                  }
                  Update: {
                    "code"?: string,"created_at"?: string,"expires_at"?: string | null,"id"?: never,"is_active"?: boolean,"max_discount"?: number | null,"min_subtotal"?: number,"starts_at"?: string | null,"type"?: Database["public"]['Enums']["coupon_type"],"usage_limit"?: number | null,"used_count"?: number,"value"?: number
                  }
                  Relationships: [
                    
                  ]
                },"inventory_movements": {
                  Row: {
                    "actor_id": string | null,"created_at": string,"effective_on": string,"id": number,"product_id": number,"quantity_delta": number,"source_ref": string | null,"source_type": string,"unit_cost_lyd": number,"value_delta_lyd": number
                  }
                  ComputedFields: never
                  Insert: {
                    "actor_id"?: string | null,"created_at"?: string,"effective_on"?: string,"id"?: never,"product_id": number,"quantity_delta": number,"source_ref"?: string | null,"source_type": string,"unit_cost_lyd"?: number,"value_delta_lyd": number
                  }
                  Update: {
                    "actor_id"?: string | null,"created_at"?: string,"effective_on"?: string,"id"?: never,"product_id"?: number,"quantity_delta"?: number,"source_ref"?: string | null,"source_type"?: string,"unit_cost_lyd"?: number,"value_delta_lyd"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "inventory_movements_product_id_fkey"
      columns: ["product_id"]
isOneToOne: false
      referencedRelation: "products"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "inventory_movements_actor_id_fkey"
      columns: ["actor_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"inventory_receipt_items": {
                  Row: {
                    "id": number,"landed_cost_lyd": number,"landed_cost_usd": number | null,"product_id": number,"product_name": string,"quantity": number,"quantity_unit": "piece","receipt_id": string,"supplier_unit_cost_original": number,"unit_cost_lyd": number,"unit_cost_usd": number | null,"variant_id": number | null
                  }
                  ComputedFields: never
                  Insert: {
                    "id"?: never,"landed_cost_lyd": number,"landed_cost_usd"?: number | null,"product_id": number,"product_name": string,"quantity": number,"quantity_unit"?: "piece","receipt_id": string,"supplier_unit_cost_original"?: number,"unit_cost_lyd": number,"unit_cost_usd"?: number | null,"variant_id"?: number | null
                  }
                  Update: {
                    "id"?: never,"landed_cost_lyd"?: number,"landed_cost_usd"?: number | null,"product_id"?: number,"product_name"?: string,"quantity"?: number,"quantity_unit"?: "piece","receipt_id"?: string,"supplier_unit_cost_original"?: number,"unit_cost_lyd"?: number,"unit_cost_usd"?: number | null,"variant_id"?: number | null
                  }
                  Relationships: []
                },"inventory_receipts": {
                  Row: {
                    "arrived_on": string | null,"arrival_idempotency_key": string | null,"created_at": string,"created_by": string | null,"customs_cost_lyd": number,"customs_cost_usd": number | null,"draft_idempotency_key": string | null,"draft_request_payload": Json | null,"exchange_rate": number | null,"expected_arrival_on": string | null,"goods_cost_lyd": number,"goods_cost_usd": number | null,"id": string,"invoice_on": string,"invoice_ref": string | null,"notes": string | null,"one_time_inventory_edit_used_at": string | null,"paid_before_system_lyd": number,"paid_before_system_note": string | null,"paid_before_system_type": string,"pending_items": Json | null,"received_on": string,"shipping_cost_lyd": number,"shipping_cost_usd": number | null,"status": "in_transit" | "received","supplier_id": number,"supplier_invoice_currency": string,"supplier_invoice_fx_rate_cny_per_usd": number,"supplier_invoice_total_original": number,"total_cost_lyd": number,"total_cost_usd": number | null
                  }
                  ComputedFields: never
                  Insert: {
                    "arrived_on"?: string | null,"arrival_idempotency_key"?: string | null,"created_at"?: string,"created_by"?: string | null,"customs_cost_lyd"?: number,"customs_cost_usd"?: number | null,"draft_idempotency_key"?: string | null,"draft_request_payload"?: Json | null,"exchange_rate"?: number | null,"expected_arrival_on"?: string | null,"goods_cost_lyd": number,"goods_cost_usd"?: number | null,"id"?: string,"invoice_on"?: string,"invoice_ref"?: string | null,"notes"?: string | null,"one_time_inventory_edit_used_at"?: string | null,"paid_before_system_lyd"?: number,"paid_before_system_note"?: string | null,"paid_before_system_type"?: string,"pending_items"?: Json | null,"received_on": string,"shipping_cost_lyd"?: number,"shipping_cost_usd"?: number | null,"status"?: "in_transit" | "received","supplier_id": number,"supplier_invoice_currency"?: string,"supplier_invoice_fx_rate_cny_per_usd"?: number,"supplier_invoice_total_original"?: number,"total_cost_lyd": number,"total_cost_usd"?: number | null
                  }
                  Update: {
                    "arrived_on"?: string | null,"arrival_idempotency_key"?: string | null,"created_at"?: string,"created_by"?: string | null,"customs_cost_lyd"?: number,"customs_cost_usd"?: number | null,"draft_idempotency_key"?: string | null,"draft_request_payload"?: Json | null,"exchange_rate"?: number | null,"expected_arrival_on"?: string | null,"goods_cost_lyd"?: number,"goods_cost_usd"?: number | null,"id"?: string,"invoice_on"?: string,"invoice_ref"?: string | null,"notes"?: string | null,"one_time_inventory_edit_used_at"?: string | null,"paid_before_system_lyd"?: number,"paid_before_system_note"?: string | null,"paid_before_system_type"?: string,"pending_items"?: Json | null,"received_on"?: string,"shipping_cost_lyd"?: number,"shipping_cost_usd"?: number | null,"status"?: "in_transit" | "received","supplier_id"?: number,"supplier_invoice_currency"?: string,"supplier_invoice_fx_rate_cny_per_usd"?: number,"supplier_invoice_total_original"?: number,"total_cost_lyd"?: number,"total_cost_usd"?: number | null
                  }
                   Relationships: []
                 },"inventory_receipt_attachments": {
                   Row: {
                     "content_type": string,"created_at": string,"file_name": string,"file_size": number,"id": number,"object_path": string,"receipt_id": string,"uploaded_by": string | null
                   }
                   ComputedFields: never
                   Insert: {
                     "content_type": string,"created_at"?: string,"file_name": string,"file_size": number,"id"?: never,"object_path": string,"receipt_id": string,"uploaded_by"?: string | null
                   }
                   Update: {
                     "content_type"?: string,"created_at"?: string,"file_name"?: string,"file_size"?: number,"id"?: never,"object_path"?: string,"receipt_id"?: string,"uploaded_by"?: string | null
                   }
                   Relationships: [
                     {
       foreignKeyName: "inventory_receipt_attachments_receipt_id_fkey"
       columns: ["receipt_id"]
 isOneToOne: false
       referencedRelation: "inventory_receipts"
       referencedColumns: ["id"]
     }
                   ]
                 },"order_costs": {
                  Row: {
                    "cost_total": number,"order_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "cost_total"?: number,"order_id": string
                  }
                  Update: {
                    "cost_total"?: number,"order_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "order_costs_order_id_fkey"
      columns: ["order_id"]
isOneToOne: true
      referencedRelation: "orders"
      referencedColumns: ["id"]
    }
                  ]
                },"order_item_costs": {
                  Row: {
                    "order_item_id": number,"unit_cost": number
                  }
                  ComputedFields: never
                  Insert: {
                    "order_item_id": number,"unit_cost"?: number
                  }
                  Update: {
                    "order_item_id"?: number,"unit_cost"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "order_item_costs_order_item_id_fkey"
      columns: ["order_item_id"]
isOneToOne: true
      referencedRelation: "order_items"
      referencedColumns: ["id"]
    }
                  ]
                },"order_items": {
                  Row: {
                    "id": number,"image_path": string | null,"line_total": number,"line_total_usd": number | null,"order_id": string,"product_id": number | null,"product_name": string,"product_slug": string | null,"quantity": number,"unit_price": number,"unit_sale_price": number,"unit_sale_price_usd": number | null,"variant_id": number | null
                  }
                  ComputedFields: never
                  Insert: {
                    "id"?: never,"image_path"?: string | null,"line_total": number,"line_total_usd"?: number | null,"order_id": string,"product_id"?: number | null,"product_name": string,"product_slug"?: string | null,"quantity": number,"unit_price": number,"unit_sale_price": number,"unit_sale_price_usd"?: number | null,"variant_id"?: number | null
                  }
                  Update: {
                    "id"?: never,"image_path"?: string | null,"line_total"?: number,"line_total_usd"?: number | null,"order_id"?: string,"product_id"?: number | null,"product_name"?: string,"product_slug"?: string | null,"quantity"?: number,"unit_price"?: number,"unit_sale_price"?: number,"unit_sale_price_usd"?: number | null,"variant_id"?: number | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "order_items_order_id_fkey"
      columns: ["order_id"]
isOneToOne: false
      referencedRelation: "orders"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "order_items_product_id_fkey"
      columns: ["product_id"]
isOneToOne: false
      referencedRelation: "products"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "order_items_variant_id_fkey"
      columns: ["variant_id"]
isOneToOne: false
      referencedRelation: "product_variants"
      referencedColumns: ["id"]
    }
                  ]
                },"orders": {
                  Row: {
                    "address": string,"bundle_discount_lyd": number,"bundle_discount_usd": number,"city_id": number | null,"city_name": string,"coupon_code": string | null,"coupon_discount": number,"coupon_id": number | null,"created_at": string,"customer_name": string,"delivery_fee": number,"id": string,"notes": string | null,"order_number": string,"payment_currency": "LYD" | "USD","payment_exchange_rate_lyd": number | null,"payment_method": Database["public"]['Enums']["payment_method"],"payment_received_at": string | null,"payment_total": number,"phone": string,"product_discount": number,"rejection_reason": string | null,"status": Database["public"]['Enums']["order_status"],"subtotal": number,"total": number,"tracking_number": string | null,"tracking_provider": string | null,"updated_at": string,"user_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "address": string,"bundle_discount_lyd"?: number,"bundle_discount_usd"?: number,"city_id"?: number | null,"city_name": string,"coupon_code"?: string | null,"coupon_discount"?: number,"coupon_id"?: number | null,"created_at"?: string,"customer_name": string,"delivery_fee"?: number,"id"?: string,"notes"?: string | null,"order_number"?: string,"payment_currency"?: "LYD" | "USD","payment_exchange_rate_lyd"?: number | null,"payment_method": Database["public"]['Enums']["payment_method"],"payment_received_at"?: string | null,"payment_total"?: number,"phone": string,"product_discount": number,"rejection_reason"?: string | null,"status"?: Database["public"]['Enums']["order_status"],"subtotal": number,"total": number,"tracking_number"?: string | null,"tracking_provider"?: string | null,"updated_at"?: string,"user_id"?: string | null
                  }
                  Update: {
                    "address"?: string,"bundle_discount_lyd"?: number,"bundle_discount_usd"?: number,"city_id"?: number | null,"city_name"?: string,"coupon_code"?: string | null,"coupon_discount"?: number,"coupon_id"?: number | null,"created_at"?: string,"customer_name"?: string,"delivery_fee"?: number,"id"?: string,"notes"?: string | null,"order_number"?: string,"payment_currency"?: "LYD" | "USD","payment_exchange_rate_lyd"?: number | null,"payment_method"?: Database["public"]['Enums']["payment_method"],"payment_received_at"?: string | null,"payment_total"?: number,"phone"?: string,"product_discount"?: number,"rejection_reason"?: string | null,"status"?: Database["public"]['Enums']["order_status"],"subtotal"?: number,"total"?: number,"tracking_number"?: string | null,"tracking_provider"?: string | null,"updated_at"?: string,"user_id"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "orders_city_id_fkey"
      columns: ["city_id"]
isOneToOne: false
      referencedRelation: "cities"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "orders_coupon_id_fkey"
      columns: ["coupon_id"]
isOneToOne: false
      referencedRelation: "coupons"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "orders_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"product_costs": {
                  Row: {
                    "cost_usd": number,"product_id": number,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "cost_usd": number,"product_id": number,"updated_at"?: string
                  }
                  Update: {
                    "cost_usd"?: number,"product_id"?: number,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "product_costs_product_id_fkey"
      columns: ["product_id"]
isOneToOne: true
      referencedRelation: "products"
      referencedColumns: ["id"]
    }
                  ]
                },"product_images": {
                  Row: {
                    "alt": string | null,"created_at": string,"id": number,"path": string,"product_id": number,"sort_order": number
                  }
                  ComputedFields: never
                  Insert: {
                    "alt"?: string | null,"created_at"?: string,"id"?: never,"path": string,"product_id": number,"sort_order"?: number
                  }
                  Update: {
                    "alt"?: string | null,"created_at"?: string,"id"?: never,"path"?: string,"product_id"?: number,"sort_order"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "product_images_product_id_fkey"
      columns: ["product_id"]
isOneToOne: false
      referencedRelation: "products"
      referencedColumns: ["id"]
    }
                  ]
                },"security_rate_limits": {
                  Row: {
                    "bucket": "admin_login" | "coupon","created_at": string,"id": number,"key_hash": string
                  }
                  ComputedFields: never
                  Insert: {
                    "bucket": "admin_login" | "coupon","created_at"?: string,"id"?: never,"key_hash": string
                  }
                  Update: {
                    "bucket"?: "admin_login" | "coupon","created_at"?: string,"id"?: never,"key_hash"?: string
                  }
                  Relationships: []
                },"products": {
                  Row: {
                    "brand_id": number | null,"category_id": number | null,"created_at": string,"created_by": string | null,"description": string | null,"discount_percent": number,"id": number,"is_active": boolean,"is_featured": boolean,"is_low_stock": boolean,"name": string,"offer_ends_at": string | null,"price": number,"price_usd": number,"quantity_offer_min_quantity": number | null,"quantity_offer_price_usd": number | null,"quantity_offer_tiers": Json,"rating_avg": number,"rating_count": number,"reorder_threshold": number,"sale_price": number | null,"search_text": string | null,"show_in_coming_soon": boolean,"show_stock_quantity": boolean,"sku": string | null,"slug": string,"sold_count": number,"specs": NonNullable<Json>,"stock": number,"unassigned_stock": number,"updated_at": string,"warranty_months": number
                  }
                  ComputedFields: never
                  Insert: {
                    "brand_id"?: number | null,"category_id"?: number | null,"created_at"?: string,"created_by"?: string | null,"description"?: string | null,"discount_percent"?: number,"id"?: never,"is_active"?: boolean,"is_featured"?: boolean,"name": string,"offer_ends_at"?: string | null,"price"?: number,"price_usd"?: number,"quantity_offer_min_quantity"?: number | null,"quantity_offer_price_usd"?: number | null,"quantity_offer_tiers"?: Json,"rating_avg"?: number,"rating_count"?: number,"reorder_threshold"?: number,"sale_price"?: never,"search_text"?: never,"show_in_coming_soon"?: boolean,"show_stock_quantity"?: boolean,"sku"?: string | null,"slug": string,"sold_count"?: number,"specs"?: NonNullable<Json>,"stock"?: number,"unassigned_stock"?: number,"updated_at"?: string,"warranty_months"?: number
                  }
                  Update: {
                    "brand_id"?: number | null,"category_id"?: number | null,"created_at"?: string,"created_by"?: string | null,"description"?: string | null,"discount_percent"?: number,"id"?: never,"is_active"?: boolean,"is_featured"?: boolean,"name"?: string,"offer_ends_at"?: string | null,"price"?: number,"price_usd"?: number,"quantity_offer_min_quantity"?: number | null,"quantity_offer_price_usd"?: number | null,"quantity_offer_tiers"?: Json,"rating_avg"?: number,"rating_count"?: number,"reorder_threshold"?: number,"sale_price"?: never,"search_text"?: never,"show_in_coming_soon"?: boolean,"show_stock_quantity"?: boolean,"sku"?: string | null,"slug"?: string,"sold_count"?: number,"specs"?: NonNullable<Json>,"stock"?: number,"unassigned_stock"?: number,"updated_at"?: string,"warranty_months"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "products_brand_id_fkey"
      columns: ["brand_id"]
isOneToOne: false
      referencedRelation: "brands"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "products_category_id_fkey"
      columns: ["category_id"]
isOneToOne: false
      referencedRelation: "categories"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "products_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"product_variants": {
                  Row: {
                    "color_hex": string,"color_name": string,"created_at": string,"id": number,"image_path": string,"is_active": boolean,"product_id": number,"sku": string | null,"stock": number,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "color_hex": string,"color_name": string,"created_at"?: string,"id"?: never,"image_path": string,"is_active"?: boolean,"product_id": number,"sku"?: string | null,"stock"?: number,"updated_at"?: string
                  }
                  Update: {
                    "color_hex"?: string,"color_name"?: string,"created_at"?: string,"id"?: never,"image_path"?: string,"is_active"?: boolean,"product_id"?: number,"sku"?: string | null,"stock"?: number,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "product_variants_product_id_fkey"
      columns: ["product_id"]
isOneToOne: false
      referencedRelation: "products"
      referencedColumns: ["id"]
    }
                  ]
                },"profiles": {
                  Row: {
                    "admin_permissions": Json | null,"created_at": string,"full_name": string | null,"id": string,"is_owner": boolean,"phone": string | null,"preferred_currency": string,"role": Database["public"]['Enums']["user_role"],"updated_at": string,"username": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "admin_permissions"?: Json | null,"created_at"?: string,"full_name"?: string | null,"id": string,"is_owner"?: boolean,"phone"?: string | null,"preferred_currency"?: string,"role"?: Database["public"]['Enums']["user_role"],"updated_at"?: string,"username"?: string | null
                  }
                  Update: {
                    "admin_permissions"?: Json | null,"created_at"?: string,"full_name"?: string | null,"id"?: string,"is_owner"?: boolean,"phone"?: string | null,"preferred_currency"?: string,"role"?: Database["public"]['Enums']["user_role"],"updated_at"?: string,"username"?: string | null
                  }
                  Relationships: [
                    
                  ]
                },"reviews": {
                  Row: {
                    "author_name": string,"comment": string | null,"created_at": string,"id": number,"product_id": number,"rating": number,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "author_name"?: string,"comment"?: string | null,"created_at"?: string,"id"?: never,"product_id": number,"rating": number,"user_id": string
                  }
                  Update: {
                    "author_name"?: string,"comment"?: string | null,"created_at"?: string,"id"?: never,"product_id"?: number,"rating"?: number,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "reviews_product_id_fkey"
      columns: ["product_id"]
isOneToOne: false
      referencedRelation: "products"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "reviews_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"store_settings": {
                  Row: {
                    "id": number,"updated_at": string,"usd_to_lyd": number
                  }
                  ComputedFields: never
                  Insert: {
                    "id"?: number,"updated_at"?: string,"usd_to_lyd": number
                  }
                  Update: {
                    "id"?: number,"updated_at"?: string,"usd_to_lyd"?: number
                  }
                  Relationships: [
                    
                  ]
                },"supplier_payments": {
                  Row: {
                    "amount_lyd": number,"amount_usd": number | null,"bank_name": string | null,"created_at": string,"created_by": string | null,"exchange_rate": number | null,"id": number,"notes": string | null,"paid_on": string,"payment_method": Database["public"]['Enums']["payment_method"],"payment_type": "goods" | "shipping" | "unclassified","receipt_id": string,"treasury_account_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "amount_lyd": number,"amount_usd"?: number | null,"bank_name"?: string | null,"created_at"?: string,"created_by"?: string | null,"exchange_rate"?: number | null,"id"?: never,"notes"?: string | null,"paid_on": string,"payment_method": Database["public"]['Enums']["payment_method"],"payment_type"?: "goods" | "shipping" | "unclassified","receipt_id": string,"treasury_account_id"?: string | null
                  }
                  Update: {
                    "amount_lyd"?: number,"amount_usd"?: number | null,"bank_name"?: string | null,"created_at"?: string,"created_by"?: string | null,"exchange_rate"?: number | null,"id"?: never,"notes"?: string | null,"paid_on"?: string,"payment_method"?: Database["public"]['Enums']["payment_method"],"payment_type"?: "goods" | "shipping" | "unclassified","receipt_id"?: string,"treasury_account_id"?: string | null
                  }
                  Relationships: []
                },"tracking_failures": {
                  Row: {
                    "attempted_at": string,"id": number,"order_number": string
                  }
                  ComputedFields: never
                  Insert: {
                    "attempted_at"?: string,"id"?: never,"order_number": string
                  }
                  Update: {
                    "attempted_at"?: string,"id"?: never,"order_number"?: string
                  }
                  Relationships: [
                    
                  ]
                },"wishlists": {
                  Row: {
                    "created_at": string,"product_id": number,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"product_id": number,"user_id": string
                  }
                  Update: {
                    "created_at"?: string,"product_id"?: number,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "wishlists_product_id_fkey"
      columns: ["product_id"]
isOneToOne: false
      referencedRelation: "products"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "wishlists_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"zakat_assessments": {
                  Row: {
                    "assessment_date": string,"bank_lyd": number,"cash_lyd": number,"created_at": string,"created_by": string | null,"haul_complete": boolean,"haul_end_date": string,"haul_start_date": string,"id": number,"inventory_value_lyd": number,"net_zakatable_lyd": number,"nisab_lyd": number,"other_liabilities_lyd": number,"receivables_lyd": number,"supplier_payables_lyd": number,"unpaid_expenses_lyd": number,"zakat_due_lyd": number
                  }
                  ComputedFields: never
                  Insert: {
                    "assessment_date": string,"bank_lyd": number,"cash_lyd": number,"created_at"?: string,"created_by"?: string | null,"haul_complete": boolean,"haul_end_date": string,"haul_start_date": string,"id"?: never,"inventory_value_lyd": number,"net_zakatable_lyd": number,"nisab_lyd": number,"other_liabilities_lyd": number,"receivables_lyd": number,"supplier_payables_lyd": number,"unpaid_expenses_lyd": number,"zakat_due_lyd": number
                  }
                  Update: {
                    "assessment_date"?: string,"bank_lyd"?: number,"cash_lyd"?: number,"created_at"?: string,"created_by"?: string | null,"haul_complete"?: boolean,"haul_end_date"?: string,"haul_start_date"?: string,"id"?: never,"inventory_value_lyd"?: number,"net_zakatable_lyd"?: number,"nisab_lyd"?: number,"other_liabilities_lyd"?: number,"receivables_lyd"?: number,"supplier_payables_lyd"?: number,"unpaid_expenses_lyd"?: number,"zakat_due_lyd"?: number
                  }
                  Relationships: []
                }
          }
          Views: {
            [_ in never]: never
          }
          Functions: {
            "admin_save_bundle_offer":
 { Args: { "p_description": string | null,"p_ends_at": string | null,"p_id": number | null,"p_is_active": boolean,"p_items": Json,"p_name": string,"p_price_lyd": number,"p_price_usd": number,"p_starts_at": string | null }; Returns: number
                            },
            "bundle_offer_is_public":
 { Args: { "p_bundle_id": number }; Returns: boolean
                            },
            "admin_external_sales_report":
{ Args: { "p_from": string,"p_to": string }; Returns: Json
                           },
            "admin_treasury_account_balances":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
            "admin_accounting_report":
{ Args: { "p_from": string,"p_to": string }; Returns: Json
                           },
            "admin_treasury_report":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"admin_treasury_method_balances":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
            "prepare_order_with_warranty_serials":
{ Args: { "p_assignments": Json,"p_order_id": string }; Returns: undefined
                           },
            "deliver_order_with_warranty_serials":
{ Args: { "p_assignments": Json,"p_order_id": string }; Returns: undefined
                           },
            "save_order_warranty_serials":
{ Args: { "p_assignments": Json,"p_order_id": string }; Returns: undefined
                           },
            "confirm_order_payment_received":
{ Args: { "p_order_id": string }; Returns: Json
                           },
            "record_accounting_expense_payment_for_account":
{ Args: { "p_account_id": string,"p_amount_lyd": number,"p_expense_id": number,"p_notes"?: string | null,"p_paid_on": string }; Returns: number
                           },
            "record_external_sale":
{ Args: { "p_account_id": string,"p_currency": string,"p_idempotency_key": string,"p_items": Json,"p_sale_date": string,"p_source": string,"p_source_name": string }; Returns: Json
                           },
            "record_external_sale_with_customer":
{ Args: { "p_account_id": string,"p_currency": string,"p_customer_city": string,"p_customer_name": string,"p_customer_phone": string,"p_idempotency_key": string,"p_items": Json,"p_payment_method": Database["public"]['Enums']["payment_method"],"p_sale_date": string,"p_source": string,"p_source_name": string }; Returns: Json
                           },
            "record_external_sale_with_warranty":
{ Args: { "p_account_id": string,"p_currency": string,"p_customer_city": string,"p_customer_name": string,"p_customer_phone": string,"p_idempotency_key": string,"p_items": Json,"p_payment_method": Database["public"]['Enums']["payment_method"],"p_sale_date": string,"p_source": string,"p_source_name": string }; Returns: Json
                           },
            "record_supplier_payment_for_account":
{ Args: { "p_account_id": string,"p_amount": number,"p_currency": string,"p_notes"?: string | null,"p_paid_on": string,"p_payment_type": string,"p_receipt_id": string }; Returns: number
                           },
            "reopen_received_inventory_shipment":
{ Args: { "p_expected_arrival_on": string,"p_paid_before_system_type": string,"p_receipt_id": string }; Returns: Json
                           },
            "record_treasury_cash_out_account":
{ Args: { "p_account_id": string,"p_amount": number,"p_category": string,"p_currency": string,"p_description": string,"p_notes"?: string | null,"p_paid_on": string }; Returns: number
                           },
            "record_treasury_external_income":
{ Args: { "p_account_id": string,"p_amount": number,"p_category": string,"p_currency": string,"p_description": string,"p_received_on": string }; Returns: number
                           },
            "set_treasury_opening_balances":
{ Args: { "p_balances": Json,"p_opening_on": string }; Returns: undefined
                           },
"record_treasury_cash_out":
{ Args: { "p_amount": number,"p_bank_name"?: string | null,"p_category": string,"p_created_by": string,"p_currency": string,"p_description": string,"p_notes": string,"p_paid_on": string,"p_payment_method": Database["public"]['Enums']["payment_method"] }; Returns: number
                           },
            "admin_report":
{ Args: { "p_from": string,"p_to": string }; Returns: Json
                           },
"calculate_zakat_estimate":
{ Args: { "p_assessment_date": string,"p_bank_lyd": number,"p_cash_lyd": number,"p_haul_start_date": string,"p_nisab_lyd": number,"p_other_liabilities_lyd": number,"p_receivables_lyd": number }; Returns: Json
                           },
"calculate_zakat_estimate_hijri":
{ Args: { "p_assessment_date": string,"p_bank_lyd": number,"p_cash_lyd": number,"p_haul_end_date": string,"p_haul_start_date": string,"p_nisab_lyd": number,"p_other_liabilities_lyd": number,"p_receivables_lyd": number }; Returns: Json
                           },
"ceil5":
{ Args: { "p_value": number }; Returns: number
                           },
"coupon_discount_for":
{ Args: { "p_coupon": Omit<Database["public"]['Tables']["coupons"]['Row'], Database["public"]['Tables']["coupons"]['ComputedFields']>,"p_subtotal": number }; Returns: number
                           },
"discounted_price":
{ Args: { "p_percent": number,"p_price": number }; Returns: number
                           },
"generate_recurring_accounting_expenses":
{ Args: { "p_month": string }; Returns: number
                           },
            "get_monthly_salary_generation_status":
{ Args: Record<PropertyKey, never>; Returns: {
               "details": string,
"finished_at": string | null,
"job_exists": boolean,
"run_status": string,
"started_at": string | null
             }[]
                            },
"get_my_order":
{ Args: { "p_order_number": string }; Returns: Json
                           },
"get_order_by_id":
{ Args: { "p_order_id": string }; Returns: Json
                           },
"has_purchased":
{ Args: { "p_product_id": number }; Returns: boolean
                           },
"is_admin":
{ Args: Record<PropertyKey, never>; Returns: boolean
                           },
            "is_product_admin":
{ Args: Record<PropertyKey, never>; Returns: boolean
                           },
"normalize_search":
{ Args: { "p_text": string }; Returns: string
                           },
"order_summary":
{ Args: { "p_order_id": string }; Returns: Json
                           },
"place_order":
{ Args: { "p_address": string,"p_city_id": number,"p_coupon_code"?: string,"p_customer_name": string,"p_items": Json,"p_notes"?: string,"p_payment_method": Database["public"]['Enums']["payment_method"],"p_phone": string }; Returns: Json
                           },
"place_order_with_city":
 { Args: { "p_address": string,"p_city_id": number | null,"p_city_name": string,"p_coupon_code"?: string,"p_customer_name": string,"p_items": Json,"p_notes"?: string,"p_payment_currency": string,"p_payment_method": Database["public"]['Enums']["payment_method"],"p_phone": string }; Returns: Json
                            },
"save_product_variants":
{ Args: { "p_product_id": number,"p_variants": Json }; Returns: undefined
                           },
            "add_product_variants":
{ Args: { "p_product_id": number,"p_variants": Json }; Returns: undefined
                           },
            "product_manager_daily_sales":
{ Args: { "p_day": string }; Returns: { "items_sold": number,"net_sales": number,"orders_count": number }[]
                           },
             "product_manager_daily_sales_with_external":
 { Args: { "p_day": string }; Returns: { "external_sales_count": number,"items_sold": number,"net_sales": number,"store_orders_count": number }[]
                            },
"edit_inventory_receipt":
{ Args: { "p_customs_cost_usd": number,"p_invoice_ref": string,"p_items": Json,"p_notes": string,"p_received_on": string,"p_receipt_id": string,"p_shipping_cost_usd": number,"p_supplier_id": number }; Returns: undefined
                            },
"edit_inventory_receipt_with_invoice_currency":
{ Args: { "p_customs_cost_usd": number,"p_invoice_currency": string,"p_invoice_exchange_rate": number,"p_invoice_total_original": number,"p_invoice_ref": string,"p_items": Json,"p_notes": string,"p_received_on": string,"p_receipt_id": string,"p_shipping_cost_usd": number,"p_supplier_id": number }; Returns: undefined
                            },
"correct_received_inventory_receipt_financials_once":
{ Args: { "p_customs_cost_usd": number,"p_invoice_currency": string,"p_invoice_exchange_rate": number,"p_invoice_total_original": number,"p_items": Json,"p_receipt_id": string,"p_shipping_cost_usd": number }; Returns: undefined
                            },
"create_pending_inventory_shipment_usd":
{ Args: { "p_customs_cost_usd": number,"p_expected_arrival_on": string | null,"p_idempotency_key": string,"p_invoice_ref": string,"p_items": Json,"p_notes": string,"p_shipping_cost_usd": number,"p_supplier_id": number }; Returns: Json
                            },
"create_pending_inventory_shipment_with_invoice_currency":
{ Args: { "p_customs_cost_usd": number,"p_expected_arrival_on": string | null,"p_idempotency_key": string,"p_invoice_currency": string,"p_invoice_exchange_rate": number,"p_invoice_total_original": number,"p_invoice_ref": string,"p_items": Json,"p_notes": string,"p_shipping_cost_usd": number,"p_supplier_id": number }; Returns: Json
                            },
"receive_pending_inventory_shipment":
{ Args: { "p_received_on": string,"p_receipt_id": string }; Returns: Json
                            },
"receive_pending_inventory_shipment_with_invoice_currency":
{ Args: { "p_received_on": string,"p_receipt_id": string }; Returns: Json
                            },
"receive_inventory_shipment":
{ Args: { "p_customs_cost_lyd": number,"p_invoice_ref": string,"p_items": Json,"p_notes": string,"p_received_on": string,"p_shipping_cost_lyd": number,"p_supplier_id": number }; Returns: string
                           },
             "receive_inventory_shipment_usd":
{ Args: { "p_customs_cost_usd": number,"p_invoice_ref": string,"p_items": Json,"p_notes": string,"p_received_on": string,"p_shipping_cost_usd": number,"p_supplier_id": number }; Returns: string
                           },
"receive_inventory_shipment_usd_idempotent":
{ Args: { "p_customs_cost_usd": number,"p_idempotency_key": string,"p_invoice_ref": string,"p_items": Json,"p_notes": string,"p_received_on": string,"p_shipping_cost_usd": number,"p_supplier_id": number }; Returns: Json
                           },
"record_accounting_expense_payment":
{ Args: { "p_amount_lyd": number,"p_bank_name"?: string | null,"p_expense_id": number,"p_notes"?: string,"p_paid_on": string,"p_payment_method": Database["public"]['Enums']["payment_method"] }; Returns: number
                           },
"record_supplier_payment":
{ Args: { "p_amount_lyd": number,"p_notes"?: string,"p_paid_on": string,"p_payment_method": Database["public"]['Enums']["payment_method"],"p_receipt_id": string }; Returns: number
                           },
             "record_supplier_payment_usd":
{ Args: { "p_amount_usd": number,"p_notes"?: string,"p_paid_on": string,"p_payment_method": Database["public"]['Enums']["payment_method"],"p_receipt_id": string }; Returns: number
                           },
"record_supplier_payment_currency":
{ Args: { "p_amount": number,"p_bank_name"?: string | null,"p_currency": string,"p_notes"?: string,"p_paid_on": string,"p_payment_method": Database["public"]['Enums']["payment_method"],"p_receipt_id": string }; Returns: number
                            },
"search_products":
{ Args: { "p_limit"?: number,"p_query": string }; Returns: {
              "discount_percent": number,
"id": number,
"name": string,
"price": number,
"price_usd": number,
"sale_price": number,
"slug": string
            }[] },
"track_order":
{ Args: { "p_order_number": string,"p_phone": string }; Returns: Json
                           },
"validate_coupon":
{ Args: { "p_code": string,"p_subtotal": number }; Returns: Json
                           }
          }
          Enums: {
            "accounting_expense_type": "operating"|"salary","coupon_type": "percent"|"fixed","order_status": "pending"|"confirmed"|"rejected"|"processing"|"shipped"|"delivered"|"not_delivered","payment_method": "cash"|"bank_transfer"|"onepay"|"lypay","user_role": "customer"|"admin"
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
            "coupon_type": ["percent", "fixed"],"order_status": ["pending", "confirmed", "rejected", "processing", "shipped", "delivered", "not_delivered"],"payment_method": ["cash", "bank_transfer", "onepay", "lypay"],"user_role": ["customer", "admin"]
          }
        }
} as const
