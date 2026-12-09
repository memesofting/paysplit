export type DiditCreateSessionResponse = {
  session_id: string;
  url: string;
  status: string;
  workflow_id?: string;
  workflow_version?: number;
  vendor_data?: string;
  session_kind?: string;
  callback?: string | null;
  metadata?: Record<string, unknown>;
};

export type DiditDecisionResponse = {
  session_id: string;
  status: string;
  vendor_data?: string;
  session_url?: string;
  workflow_id?: string;
  created_at?: string;
  expires_at?: string;
  [key: string]: unknown;
};

export type DiditErrorResponse = {
  detail?: string;
  code?: string;
  message?: string;
  request_id?: string;
  field?: string;
  [key: string]: unknown;
};
