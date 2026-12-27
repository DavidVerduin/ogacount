import { Archive, ArrowLeft, Check, ChevronDown, ChevronRight, CircleHelp, CircleUser, Copy, Delete, Download, FileUp, History, LogOut, Minus, Plus, Pencil, Search, Settings, Share2, ShieldCheck, Trash2, UserPlus, Users, X, type IconNode } from 'lucide';

/** Iconos de la interfaz. Solo entran en el paquete los de esta lista. */
export const ICONS: Record<string, IconNode> = { back: ArrowLeft, check: Check, next: ChevronRight, down: ChevronDown, 'circle-help': CircleHelp, user: CircleUser, out: LogOut, plus: Plus, settings: Settings, admin: ShieldCheck, users: Users, invite: UserPlus, share: Share2, close: X, copy: Copy, erase: Delete, search: Search, trash: Trash2, minus: Minus, edit: Pencil, history: History, archive: Archive, download: Download, upload: FileUp };
