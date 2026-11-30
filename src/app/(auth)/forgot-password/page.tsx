import { ForgotForm } from "@/components/auth/AuthForms";
import { getFrontendContent } from "@/lib/frontend-content";

export const metadata = { title: "Reset password" };

export default async function ForgotPasswordPage() {
  const content = await getFrontendContent();
  return <ForgotForm copy={content.auth} />;
}
