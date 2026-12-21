import React from 'react';
import {
  AlertCircle, ArrowLeft, Bell, BookOpen, Bot, CalendarDays, Check, CheckCircle2, ChevronRight,
  Clock, Cpu, FileText, Globe, Home, Image as ImageIcon, Inbox, Laptop, Layers, LayoutDashboard,
  Lock, LogOut, MessageCircle, Mic, Monitor, Paperclip, Pencil, Plus, RefreshCw, Search, Send,
  Settings, ShieldCheck, Sparkles, Star, Ticket, Trash2, User, Users, Wifi, Wrench, X, Zap,
  BarChart3, CircleHelp, Eye, Phone, SlidersHorizontal, Activity, BatteryMedium, Download,
  HeartPulse, ScanText, Thermometer, UserPlus, UsersRound,
} from 'lucide-react-native';

const MAP: Record<string, any> = {
  home: Home, ticket: Ticket, tickets: Ticket, bot: Bot, sparkles: Sparkles, user: User, users: Users,
  bell: Bell, search: Search, calendar: CalendarDays, book: BookOpen, help: CircleHelp, laptop: Laptop,
  monitor: Monitor, 'arrow-back': ArrowLeft, 'alert-circle': AlertCircle, 'check-circle': CheckCircle2,
  check: Check, star: Star, 'star-outline': Star, plus: Plus, send: Send, mic: Mic, image: ImageIcon,
  paperclip: Paperclip, x: X, 'chevron-right': ChevronRight, clock: Clock, 'shield-check': ShieldCheck,
  wrench: Wrench, settings: Settings, dashboard: LayoutDashboard, layers: Layers, message: MessageCircle,
  'log-out': LogOut, trash: Trash2, pencil: Pencil, refresh: RefreshCw, zap: Zap, file: FileText,
  globe: Globe, lock: Lock, eye: Eye, cpu: Cpu, wifi: Wifi, inbox: Inbox, chart: BarChart3,
  phone: Phone, sliders: SlidersHorizontal, 'file-tray-outline': Inbox,
  activity: Activity, battery: BatteryMedium, download: Download, 'heart-pulse': HeartPulse,
  scan: ScanText, thermometer: Thermometer, 'user-plus': UserPlus, 'users-round': UsersRound,
};

export function Icon({ name, size = 20, color = '#0B3048', fill }: { name: string; size?: number; color?: string; fill?: string }) {
  const Cmp = MAP[name] || CircleHelp;
  return <Cmp size={size} color={color} strokeWidth={1.75} fill={fill || 'none'} />;
}
