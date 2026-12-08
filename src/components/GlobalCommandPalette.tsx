import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { useMyProjectAccessScope } from "@/hooks/useProjectAccess";
import { isAdminOrOwnerRole, isOwnerRole } from "@/lib/roles";
import {
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandSeparator,
  CommandShortcut,
} from "@/components/ui/command";
import {
  BriefcaseBusiness,
  CalendarCheck2,
  CalendarDays,
  LayoutGrid,
  PhoneCall,
  Plus,
  Settings,
  ShieldCheck,
  UserCircle,
  Users,
} from "lucide-react";

interface GlobalCommandPaletteProps {
  roles: readonly string[];
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
}

interface SearchLead {
  id: string;
  name: string;
  company: string | null;
  phone: string | null;
}

interface SearchProject {
  id: string;
  name: string;
  project_id: string | null;
  brand_name: string | null;
  project_manager?: string | null;
}

export function GlobalCommandPalette({
  roles,
  open: controlledOpen,
  onOpenChange,
}: GlobalCommandPaletteProps) {
  const [internalOpen, setInternalOpen] = useState(false);
  const open = controlledOpen ?? internalOpen;
  const setOpen = onOpenChange ?? setInternalOpen;

  const [query, setQuery] = useState("");
  const [leads, setLeads] = useState<SearchLead[]>([]);
  const [projects, setProjects] = useState<SearchProject[]>([]);
  const navigate = useNavigate();
  const isAdmin = isAdminOrOwnerRole(roles);
  const isOwner = isOwnerRole(roles);
  const projectAccess = useMyProjectAccessScope();

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setOpen(!open);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, setOpen]);

  useEffect(() => {
    if (!open) {
      setQuery("");
      return;
    }
    const trimmed = query.trim();
    if (trimmed.length < 2) {
      setLeads([]);
      setProjects([]);
      return;
    }

    let active = true;
    const timer = window.setTimeout(async () => {
      const escaped = trimmed.replace(/[%_]/g, "");
      const [leadRes, projectRes] = await Promise.all([
        supabase
          .from("leads")
          .select("id,name,company,phone")
          .or(`name.ilike.%${escaped}%,phone.ilike.%${escaped}%,company.ilike.%${escaped}%`)
          .limit(6),
        supabase
          .from("projects")
          .select("id,name,project_id,brand_name,project_manager")
          .or(`name.ilike.%${escaped}%,project_id.ilike.%${escaped}%,brand_name.ilike.%${escaped}%`)
          .limit(isAdmin ? 6 : 20),
      ]);
      if (!active) return;
      if (!leadRes.error) setLeads((leadRes.data ?? []) as SearchLead[]);
      if (!projectRes.error) {
        const rows = (projectRes.data ?? []) as SearchProject[];
        setProjects(
          isAdmin
            ? rows
            : rows.filter((p) => projectAccess.canViewProject({ id: p.id, project_manager: p.project_manager })).slice(0, 6),
        );
      }
    }, 180);

    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [open, query]);

  const pages = useMemo(() => {
    const list = [
      { label: "My Day", url: "/my-day", icon: CalendarCheck2, adminOnly: false, ownerOnly: false },
      { label: "Leads", url: "/leads", icon: LayoutGrid, adminOnly: false, ownerOnly: false },
      { label: "Follow-ups Due", url: "/leads?section=followups", icon: PhoneCall, adminOnly: false, ownerOnly: false },
      { label: "Projects", url: "/projects", icon: BriefcaseBusiness, adminOnly: false, ownerOnly: false },
      { label: "My Profile", url: "/profile", icon: UserCircle, adminOnly: false, ownerOnly: false },
      { label: "Settings", url: "/settings", icon: Settings, adminOnly: false, ownerOnly: false },
      { label: "Admin Dashboard", url: "/admin/dashboard", icon: ShieldCheck, adminOnly: true, ownerOnly: false },
      { label: "Day-Wise Assigned Leads", url: "/day-wise-assigned", icon: CalendarDays, adminOnly: true, ownerOnly: false },
      { label: "Employees", url: "/admin/users", icon: Users, adminOnly: true, ownerOnly: false },
    ];
    return list.filter((p) => (!p.adminOnly || isAdmin) && (!p.ownerOnly || isOwner));
  }, [isAdmin, isOwner]);

  const go = (to: string) => {
    setOpen(false);
    navigate(to);
  };

  return (
    <CommandDialog open={open} onOpenChange={setOpen}>
      <CommandInput
        placeholder="Jump to page, or search leads & projects..."
        value={query}
        onValueChange={setQuery}
      />
      <CommandList>
        <CommandEmpty>No matching pages, leads, or projects.</CommandEmpty>

        <CommandGroup heading="Quick Actions">
          <CommandItem onSelect={() => go("/leads?action=new")}>
            <Plus className="mr-2 h-4 w-4" />
            <span>Add New Lead</span>
            <CommandShortcut>N</CommandShortcut>
          </CommandItem>
          <CommandItem onSelect={() => go("/leads?section=followups")}>
            <PhoneCall className="mr-2 h-4 w-4" />
            <span>Start Follow-up Calling Queue</span>
          </CommandItem>
          {isAdmin && (
            <CommandItem onSelect={() => go("/day-wise-assigned")}>
              <CalendarDays className="mr-2 h-4 w-4" />
              <span>Day-Wise Lead Assignment Tracker</span>
            </CommandItem>
          )}
        </CommandGroup>

        {leads.length > 0 && (
          <>
            <CommandSeparator />
            <CommandGroup heading="Leads">
              {leads.map((lead) => (
                <CommandItem
                  key={lead.id}
                  value={`lead-${lead.name}-${lead.phone ?? ""}-${lead.company ?? ""}`}
                  onSelect={() => go(`/leads?leadId=${lead.id}`)}
                >
                  <LayoutGrid className="mr-2 h-4 w-4 text-muted-foreground" />
                  <span className="truncate">{lead.name}</span>
                  {(lead.company || lead.phone) && (
                    <span className="ml-2 text-xs text-muted-foreground truncate">
                      {[lead.company, lead.phone].filter(Boolean).join(" · ")}
                    </span>
                  )}
                </CommandItem>
              ))}
            </CommandGroup>
          </>
        )}

        {projects.length > 0 && (
          <>
            <CommandSeparator />
            <CommandGroup heading="Projects">
              {projects.map((project) => (
                <CommandItem
                  key={project.id}
                  value={`project-${project.name}-${project.project_id ?? ""}`}
                  onSelect={() => go(`/projects/${project.id}`)}
                >
                  <BriefcaseBusiness className="mr-2 h-4 w-4 text-muted-foreground" />
                  <span className="truncate">{project.name}</span>
                  {project.project_id && (
                    <CommandShortcut>{project.project_id}</CommandShortcut>
                  )}
                </CommandItem>
              ))}
            </CommandGroup>
          </>
        )}

        <CommandSeparator />
        <CommandGroup heading="Pages">
          {pages.map((p) => {
            const Icon = p.icon;
            return (
              <CommandItem key={p.url} value={p.label} onSelect={() => go(p.url)}>
                <Icon className="mr-2 h-4 w-4 text-muted-foreground" />
                <span>{p.label}</span>
              </CommandItem>
            );
          })}
        </CommandGroup>
      </CommandList>
    </CommandDialog>
  );
}

