import type { ReactNode } from "react";

export const metadata = {
  title: "SecSheet Review Studio",
  description: "Review security questionnaire answers locally, with exact source citations.",
};

export default function StudioLayout({ children }: { children: ReactNode }) {
  return <>{children}</>;
}
