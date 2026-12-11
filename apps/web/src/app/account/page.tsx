import { redirect } from 'next/navigation';
import { AccountSettingsClient } from '@/components/account-settings-client';
import { getServerSession } from '@/lib/api-server';

export default async function AccountPage() {
  const user = await getServerSession();
  if (!user) {
    redirect('/login?next=/account');
  }

  return <AccountSettingsClient user={user} />;
}
