import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { safeRedirect } from "@/lib/redirect";
import { AuthShell } from "@/components/account/auth-shell";
import { LoginForm } from "@/components/account/auth-forms";
import { FormMessage } from "@/components/ui/form";

export const metadata: Metadata = { title: "تسجيل الدخول", robots: { index: false } };

export default async function LoginPage({ searchParams }: PageProps<"/account/login">) {
  const { next, error, registered, confirmation_disabled: confirmationDisabled } = await searchParams;
  const target = safeRedirect(next, "/account");
  if (await getCurrentUser()) redirect(target);
  return (
    <AuthShell
      title="مرحباً بعودتك"
      subtitle="سجّل دخولك لمتابعة طلباتك وعناوينك ومفضلتك."
      footer={
        <>
          ليس لديك حساب؟{" "}
          <Link href={`/account/register?next=${encodeURIComponent(target)}`} className="font-semibold text-primary-strong">
            أنشئ حساباً
          </Link>
        </>
      }
    >
      {error === "link" && (
        <div className="mb-4">
          <FormMessage>الرابط غير صالح أو انتهت صلاحيته. حاول مرة أخرى.</FormMessage>
        </div>
      )}
      {registered === "1" && (
        <div className="mb-4">
          <FormMessage tone="success">
            تم إنشاء حسابك وإرسال رسالة تأكيد إلى بريدك الإلكتروني. افتح الرسالة وأكّد بريدك، ثم سجّل الدخول.
          </FormMessage>
        </div>
      )}
      {confirmationDisabled === "1" && (
        <div className="mb-4">
          <FormMessage>
            أُنشئ الحساب لكن إعداد Supabase الحالي لم يطلب تأكيد البريد، لذلك لم تُرسل رسالة التأكيد. فعّل تأكيد البريد في إعدادات المصادقة ثم أعد التسجيل.
          </FormMessage>
        </div>
      )}
      <LoginForm next={target} />
    </AuthShell>
  );
}
