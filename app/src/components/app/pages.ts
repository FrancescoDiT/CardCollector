// The pages of the app, for the sidebar, the top bar, the dock, the bar of a phone, the menu of the person and the search of everything. A new page has one
// line here, and is in all of them.
import {
  ArrowLeftRightIcon, ChartNoAxesCombinedIcon, FileUpIcon, FolderOpenIcon, HeartIcon, HistoryIcon, LayersIcon, LayoutDashboardIcon, PackageOpenIcon, PlusIcon,
  SettingsIcon, UserRoundIcon, UserRoundXIcon, type LucideIcon,
} from "lucide-react";
import type { common } from "@/i18n/en/common.ts";

export type Entry = {
  href: string;
  /** Its name, in `common.nav`. */
  name: keyof typeof common.nav;
  icon: LucideIcon;
  /** For everybody else the page does not exist. */
  administrator?: true;
};
type Page = Entry & {
  /** In the bar of a phone, which has room for five: home, cards, collections, sets, analytics. The others are in the menu of the person. */
  phone: boolean;
};

const SETTINGS: Page = { href: "/settings", name: "settings", icon: SettingsIcon, phone: false };

/** The navigation. */
export const PAGES: readonly Page[] = [
  { href: "/", name: "home", icon: LayoutDashboardIcon, phone: true },
  { href: "/cards", name: "cards", icon: LayersIcon, phone: true },
  { href: "/collections", name: "collections", icon: FolderOpenIcon, phone: true },
  { href: "/sets", name: "sets", icon: PackageOpenIcon, phone: true },
  { href: "/wishlist", name: "wishlist", icon: HeartIcon, phone: false },
  { href: "/trades", name: "trades", icon: ArrowLeftRightIcon, phone: false },
  { href: "/history", name: "history", icon: HistoryIcon, phone: false },
  { href: "/analytics", name: "analytics", icon: ChartNoAxesCombinedIcon, phone: true },
  SETTINGS,
];

/** The menu of the person. */
export const MENU: readonly Entry[] = [
  { href: "/account", name: "account", icon: UserRoundIcon },
  SETTINGS,
  { href: "/cards/import", name: "import", icon: FileUpIcon },
  { href: "/deleted-users", name: "deletedUsers", icon: UserRoundXIcon, administrator: true },
];

/** All of them, once each. */
export const EVERY_PAGE: readonly Entry[] = [...new Set<Entry>([...PAGES, { href: "/cards/add", name: "add", icon: PlusIcon }, ...MENU])];

/** Whether the page at `path` is `href`, or is inside it. */
export const isCurrent = (href: string, path: string) => (href === "/" ? path === "/" : path === href || path.startsWith(`${href}/`));
