import type { Permission } from '@forma/shared';
import type { Dict } from '@/i18n';

export type NavSectionKey = keyof Dict['nav']['sections'];
export type NavItemKey = keyof Dict['nav']['items'];

export type NavIconName =
  | 'LayoutDashboard'
  | 'MessageSquare'
  | 'Users'
  | 'Package'
  | 'Boxes'
  | 'ShoppingBag'
  | 'Box'
  | 'Truck'
  | 'RotateCcw'
  | 'Banknote'
  | 'Sparkles'
  | 'PhoneCall'
  | 'GraduationCap'
  | 'BookOpen'
  | 'BarChart3'
  | 'UserCog'
  | 'Settings'
  | 'ShieldCheck'
  | 'ScrollText'
  | 'Building2';

export interface NavItemConfig {
  id: NavItemKey;
  section: NavSectionKey;
  href: string;
  icon: NavIconName;
  permission?: Permission;
  /** Only built routes are clickable; unbuilt modules are disabled with a phase tag. */
  status: 'active' | 'planned';
  plannedPhase?: number;
  /** Hide tenant-only items from SUPER_ADMIN (platform operator). */
  tenantOnly?: boolean;
  /** Show only to SUPER_ADMIN. */
  platformOnly?: boolean;
}

export const NAV_SECTIONS: NavSectionKey[] = ['workspace', 'operations', 'automation', 'admin'];

export const NAV_ITEMS: NavItemConfig[] = [
  {
    id: 'dashboard',
    section: 'workspace',
    href: '/dashboard',
    icon: 'LayoutDashboard',
    status: 'active',
  },
  {
    id: 'inbox',
    section: 'workspace',
    href: '/inbox',
    icon: 'MessageSquare',
    permission: 'conversations:read',
    status: 'planned',
    plannedPhase: 1,
    tenantOnly: true,
  },
  {
    id: 'customers',
    section: 'workspace',
    href: '/customers',
    icon: 'Users',
    permission: 'customers:read',
    status: 'planned',
    plannedPhase: 1,
    tenantOnly: true,
  },
  {
    id: 'products',
    section: 'operations',
    href: '/products',
    icon: 'Package',
    permission: 'products:read',
    status: 'planned',
    plannedPhase: 1,
    tenantOnly: true,
  },
  {
    id: 'inventory',
    section: 'operations',
    href: '/inventory',
    icon: 'Boxes',
    permission: 'inventory:read',
    status: 'planned',
    plannedPhase: 1,
    tenantOnly: true,
  },
  {
    id: 'orders',
    section: 'operations',
    href: '/orders',
    icon: 'ShoppingBag',
    permission: 'orders:read',
    status: 'planned',
    plannedPhase: 2,
    tenantOnly: true,
  },
  {
    id: 'packing',
    section: 'operations',
    href: '/packing',
    icon: 'Box',
    permission: 'packing:manage',
    status: 'planned',
    plannedPhase: 2,
    tenantOnly: true,
  },
  {
    id: 'delivery',
    section: 'operations',
    href: '/delivery',
    icon: 'Truck',
    permission: 'shipments:manage',
    status: 'planned',
    plannedPhase: 2,
    tenantOnly: true,
  },
  {
    id: 'returns',
    section: 'operations',
    href: '/returns',
    icon: 'RotateCcw',
    permission: 'returns:manage',
    status: 'planned',
    plannedPhase: 3,
    tenantOnly: true,
  },
  {
    id: 'payments',
    section: 'operations',
    href: '/payments',
    icon: 'Banknote',
    permission: 'payments:manage',
    status: 'planned',
    plannedPhase: 3,
    tenantOnly: true,
  },
  {
    id: 'aiSettings',
    section: 'automation',
    href: '/settings/ai',
    icon: 'Sparkles',
    permission: 'ai:configure',
    status: 'planned',
    plannedPhase: 1,
    tenantOnly: true,
  },
  {
    id: 'whatsappSettings',
    section: 'automation',
    href: '/settings/whatsapp',
    icon: 'PhoneCall',
    permission: 'whatsapp:configure',
    status: 'planned',
    plannedPhase: 1,
    tenantOnly: true,
  },
  {
    id: 'trainingStudio',
    section: 'automation',
    href: '/ai/training',
    icon: 'GraduationCap',
    permission: 'ai:train',
    status: 'planned',
    plannedPhase: 4,
    tenantOnly: true,
  },
  {
    id: 'knowledgeBase',
    section: 'automation',
    href: '/ai/knowledge',
    icon: 'BookOpen',
    permission: 'knowledge:manage',
    status: 'planned',
    plannedPhase: 4,
    tenantOnly: true,
  },
  {
    id: 'reports',
    section: 'automation',
    href: '/reports',
    icon: 'BarChart3',
    permission: 'reports:view',
    status: 'planned',
    plannedPhase: 4,
    tenantOnly: true,
  },
  {
    id: 'tenants',
    section: 'admin',
    href: '/platform/tenants',
    icon: 'Building2',
    permission: 'tenants:manage',
    status: 'planned',
    plannedPhase: 1,
    platformOnly: true,
  },
  {
    id: 'staff',
    section: 'admin',
    href: '/staff',
    icon: 'UserCog',
    permission: 'staff:manage',
    status: 'planned',
    plannedPhase: 1,
    tenantOnly: true,
  },
  {
    id: 'settings',
    section: 'admin',
    href: '/settings',
    icon: 'Settings',
    permission: 'settings:manage',
    status: 'planned',
    plannedPhase: 1,
    tenantOnly: true,
  },
  {
    id: 'auditLogs',
    section: 'admin',
    href: '/audit-logs',
    icon: 'ScrollText',
    permission: 'audit:read',
    status: 'planned',
    plannedPhase: 1,
  },
  {
    id: 'security',
    section: 'admin',
    href: '/security',
    icon: 'ShieldCheck',
    status: 'active',
  },
];
