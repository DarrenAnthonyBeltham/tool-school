import { AuthForm } from '@/components/auth-form';
import { AmbientAurora } from '@/components/motion-primitives';

function sanitizeNextPath(raw: string | undefined): string | undefined {
  if (!raw || !raw.startsWith('/') || raw.startsWith('//')) {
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
    <div className="relative flex min-h-[calc(100vh-3.75rem)] items-center justify-center overflow-hidden bg-hero-atmosphere px-4 py-12">
      <AmbientAurora variant="hero" />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-grid-subtle [mask-image:radial-gradient(ellipse_at_center,white,transparent_75%)]"
      />
      <div className="animate-hero-enter relative w-full max-w-md">
        <AuthForm mode="register" nextPath={nextPath} />
      </div>
    </div>
  );
}
