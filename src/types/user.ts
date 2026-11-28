export type UserRole = "admin" | "official" | "resident";

export type AccountMetrics = {
  total: number;
  admins: number;
  officials: number;
  residents: number;
  active: number;
  disabled: number;
};

/** New accounts per role on one calendar day (Asia/Manila), keyed YYYY-MM-DD. */
export type DailySignups = { date: string; admin: number; official: number; resident: number };

export type AccountGrowth = {
  /** Today's date key (Asia/Manila), so the chart window ends on the same day on server and client. */
  today: string;
  /** Only days with at least one signup, oldest first. */
  days: DailySignups[];
};

export type ManagedUser = {
  id: string;
  email: string;
  full_name: string;
  role: UserRole;
  position: string | null;
  is_active: boolean;
  created_at: string;
  last_sign_in_at: string | null;
};

export type UserDraft = {
  email: string;
  password: string;
  full_name: string;
  role: UserRole;
  position: string;
};
