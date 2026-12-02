import type { Metadata } from "next";
import { HelpContacts } from "./help-contacts";
import "./help.css";

export const metadata: Metadata = { title: "Help & Support" };

/** Public support page (no sign-in needed), linked from "Need help?" on the sign-in card. */
export default function HelpPage() {
  return <HelpContacts />;
}
