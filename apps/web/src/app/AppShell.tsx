import type { ReactNode } from 'react';
import {
  BookOpen,
  ChartColumn,
  ChefHat,
  House,
  Settings2,
  User,
} from 'lucide-react';
import { useCapture } from '../features/meals/CaptureContext';
import { useT } from '../i18n';
import { useBarVariant } from './connection';
import type { NavItem } from '../ui/nav';
import { OfflineBar } from '../ui/OfflineBar/OfflineBar';
import { Sidebar } from '../ui/Sidebar/Sidebar';
import { ScreenBoundary } from './ErrorBoundary';
import { TabBar } from '../ui/TabBar/TabBar';

/** Signed-in layout: tab bar below 1024px, sidebar from 1024px (styles/layout.css). */
export function AppShell({
  email,
  children,
}: {
  email?: string;
  children: ReactNode;
}) {
  const { t } = useT();
  const capture = useCapture();
  const tabs: NavItem[] = [
    { href: '/', icon: House, label: t('nav.today') },
    { href: '/diary', icon: BookOpen, label: t('nav.diary') },
    { href: '/week', icon: ChartColumn, label: t('nav.week') },
    { href: '/profile', icon: User, label: t('nav.profile'), also: '/kitchen' },
  ];
  // Desktop: «Kitchen» between Week and Profile; the tab bar keeps it under Profile (OCT-160 §1).
  const kitchen = {
    href: '/kitchen',
    icon: ChefHat,
    label: t('kitchen.title'),
  };
  const sidebar = [
    ...tabs.slice(0, 3),
    kitchen,
    { href: '/profile', icon: User, label: t('nav.profile') },
  ];
  return (
    <div className="app-shell">
      <Sidebar
        items={sidebar}
        settings={{
          href: '/settings',
          icon: Settings2,
          label: t('nav.settings'),
        }}
        email={email}
        // Desktop: the file picker, as there is usually no camera (E-1.4).
        onAdd={capture.pick}
      />
      <div className="app-shell__content">
        {/* Desktop: full width of the main area, above the title (OCT-25 §7). */}
        <OfflineBar variant={useBarVariant()} />
        {/* Screens without their own boundary, and a crash in a Screen's nav bar. */}
        <ScreenBoundary>{children}</ScreenBoundary>
      </div>
      <TabBar items={tabs} onAdd={capture.camera} onLongPress={capture.menu} />
    </div>
  );
}
