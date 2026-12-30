import { AuthForm } from '@/components/auth-form';

function sanitizeNextPath(raw: string | undefined): string | undefined {
  if (!raw || !raw.startsWith('/') || raw.startsWith('//') || raw.startsWith('/\\')) {
    return undefined;
  }
  return raw;
}

export default async function RegisterPage({
  searchParams
}: {
  searchParams: Promise<{ next?: string }>;
}) {
  const params = await searchParams;
  const nextPath = sanitizeNextPath(params.next);

  return (
    <div className="flex min-h-[calc(100dvh-3.5rem)] items-center justify-center bg-[#f8f6f1] px-4 py-12 dark:bg-[#151618]">
      <div className="animate-hero-enter w-full max-w-md">
        <AuthForm mode="register" nextPath={nextPath} />
      </div>
    </div>
  );
}
