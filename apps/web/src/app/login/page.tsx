import { AuthForm } from '@/components/auth-form';

export default async function LoginPage({
  searchParams
}: {
  searchParams: Promise<{ next?: string }>;
}) {
  const params = await searchParams;
  return (
    <div className="mx-auto flex min-h-[calc(100vh-3.5rem)] max-w-7xl items-center justify-center px-4 py-12">
      <AuthForm mode="login" nextPath={params.next} />
    </div>
  );
}