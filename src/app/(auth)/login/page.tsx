import { redirect } from "next/navigation";
import { generateTextChallenge, getSession, textChallengeEnabled } from "@/lib/auth";
import { getFrontendContent } from "@/lib/frontend-content";
import { LoginForm } from "@/components/auth/AuthForms";

export const metadata = { title: "Sign in" };

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string; reset?: string; error?: string }>;
}) {
  const sp = await searchParams;
  const session = await getSession();
  if (session) redirect("/dashboard");

  const notice =
    sp.reset === "1" ? "Password updated. Sign in with your new password." : undefined;
  const textChallenge = textChallengeEnabled() ? generateTextChallenge() : null;
  const content = await getFrontendContent();
  const brandName = [content.site.productName, content.site.productSuffix].filter(Boolean).join(" ");

  return (
    <>
      <LoginForm
        next={sp.next}
        notice={notice}
        textChallenge={textChallenge}
        copy={content.auth}
        brandName={brandName}
      />
      <p className="mt-6 text-center text-[11px] text-slate-400">
        Trouble signing in?{" "}
        <a href="/forgot-password" className="underline hover:text-slate-600">
          Reset your password
        </a>{" "}
        or{" "}
        <a href="/signup" className="underline hover:text-slate-600">
          create your own workspace
        </a>
        .
      </p>
    </>
  );
}
