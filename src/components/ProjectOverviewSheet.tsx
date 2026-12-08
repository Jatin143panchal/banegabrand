import { ChevronRight, Phone } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import {
  buildProjectOverviewRow,
  formatSheetDate,
  getCategoryBadgeClass,
  getManagerBadgeClass,
  getManufacturerBadgeClass,
  getOverviewStatusBadgeClass,
  getSocialMediaBadgeClass,
  type ProjectOverviewMeta,
} from "@/lib/projectOverview";
import type { Project, ProjectNote } from "@/lib/projectTasks";

interface ProjectOverviewSheetProps {
  projects: Project[];
  startIndex?: number;
  overviewMetaByProject: Record<string, ProjectOverviewMeta>;
  lastNotesByProject: Record<string, ProjectNote>;
  driveLinksByProject?: Record<string, string>;
  progressByProject?: Record<string, number>;
  onSelectProject: (project: Project) => void;
  getStatusLabel: (status: string) => string;
}

function CircularProgress({ value }: { value: number }) {
  const clamped = Math.min(100, Math.max(0, Math.round(value)));
  const radius = 15;
  const circumference = 2 * Math.PI * radius;
  const strokeDashoffset = circumference - (clamped / 100) * circumference;

  const strokeColor =
    clamped >= 100
      ? "stroke-emerald-500"
      : clamped >= 50
      ? "stroke-blue-600"
      : clamped > 0
      ? "stroke-amber-500"
      : "stroke-muted-foreground/30";

  const textColor =
    clamped >= 100
      ? "text-emerald-700"
      : clamped >= 50
      ? "text-blue-700"
      : clamped > 0
      ? "text-amber-700"
      : "text-muted-foreground";

  return (
    <div
      className="relative h-9 w-9 shrink-0 flex items-center justify-center"
      title={`${clamped}% completed`}
      aria-label={`${clamped}% completed`}
    >
      <svg className="h-9 w-9 -rotate-90" viewBox="0 0 36 36">
        <circle
          cx="18"
          cy="18"
          r={radius}
          fill="none"
          strokeWidth="3"
          className="stroke-muted"
        />
        <circle
          cx="18"
          cy="18"
          r={radius}
          fill="none"
          strokeWidth="3"
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={strokeDashoffset}
          className={`${strokeColor} transition-all duration-300`}
        />
      </svg>
      <span className={`absolute text-[9px] font-bold tabular-nums ${textColor}`}>
        {clamped}%
      </span>
    </div>
  );
}

function getStatusDotClass(status: string): string {
  const key = status.trim().toLowerCase();
  if (key === "active") return "bg-emerald-500";
  if (key === "on_hold" || key === "on hold") return "bg-amber-500";
  if (key === "launch" || key === "launched") return "bg-orange-500";
  if (key === "completed") return "bg-blue-500";
  if (key === "cancelled") return "bg-red-500";
  if (key === "refund") return "bg-purple-500";
  return "bg-slate-400";
}

function getPriorityBadgeClass(priority: string | null | undefined): string {
  const key = (priority || "medium").trim().toLowerCase();
  if (key === "high" || key === "urgent") return "bg-red-100 text-red-800 border-red-200";
  if (key === "low") return "bg-emerald-100 text-emerald-800 border-emerald-200";
  return "bg-amber-100 text-amber-800 border-amber-200";
}

function formatPriorityLabel(priority: string | null | undefined): string {
  const key = (priority || "medium").trim().toLowerCase();
  if (key === "high") return "High";
  if (key === "urgent") return "Urgent";
  if (key === "low") return "Low";
  return "Medium";
}

export function ProjectOverviewSheet({
  projects,
  startIndex = 0,
  overviewMetaByProject,
  lastNotesByProject,
  driveLinksByProject = {},
  progressByProject = {},
  onSelectProject,
  getStatusLabel,
}: ProjectOverviewSheetProps) {
  return (
    <div className="rounded-xl border bg-card shadow-sm overflow-hidden">
      <div className="overflow-x-auto">
        <table className="w-full border-collapse text-sm">
          <thead>
            <tr className="border-b bg-muted/50 text-left text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
              <th className="px-4 py-3 w-14 text-center">S.No</th>
              <th className="px-4 py-3 min-w-[180px]">Client Name</th>
              <th className="px-4 py-3 min-w-[140px]">Brand Name</th>
              <th className="px-4 py-3 min-w-[140px]">Project Manager</th>
              <th className="px-4 py-3 min-w-[125px]">Work Activity Date</th>
              <th className="px-4 py-3 min-w-[230px]">Work Activity</th>
              <th className="px-4 py-3 min-w-[110px]">Status</th>
              <th className="px-4 py-3 min-w-[100px]">Priority</th>
              <th className="px-4 py-3 min-w-[115px]">Category</th>
              <th className="px-4 py-3 min-w-[125px]">Manufacturer</th>
              <th className="px-4 py-3 min-w-[140px]">Social Media</th>
              <th className="px-4 py-3 min-w-[130px]">Mobile</th>
              <th className="px-3 py-3 w-10" aria-label="Open project" />
            </tr>
          </thead>
          <tbody className="divide-y divide-border/60">
            {projects.map((project, idx) => {
              const row = buildProjectOverviewRow({
                index: startIndex + idx,
                project,
                meta: overviewMetaByProject[project.id] || null,
                lastNote: lastNotesByProject[project.id] || null,
                fallbackDriveLink: driveLinksByProject[project.id] || "",
              });

              return (
                <tr
                  key={project.id}
                  onClick={() => onSelectProject(project)}
                  className="hover:bg-muted/40 cursor-pointer transition-colors group"
                >
                  <td className="px-4 py-3 text-center text-xs font-medium text-muted-foreground tabular-nums">
                    {row.sNo}
                  </td>

                  <td className="px-4 py-3">
                    <div className="flex items-center gap-3">
                      <CircularProgress
                        value={
                          typeof progressByProject[project.id] === "number"
                            ? progressByProject[project.id]
                            : (project.completion_percentage ?? 0)
                        }
                      />
                      <div className="min-w-0">
                        <p className="font-semibold text-foreground truncate max-w-[190px] group-hover:text-primary transition-colors">
                          {row.clientName}
                        </p>
                        <p className="text-[11px] text-muted-foreground font-mono">
                          {project.project_id}
                        </p>
                      </div>
                    </div>
                  </td>

                  <td className="px-4 py-3">
                    {row.brandName ? (
                      <span className="font-medium text-foreground truncate block max-w-[170px]" title={row.brandName}>
                        {row.brandName}
                      </span>
                    ) : (
                      <span className="text-xs text-muted-foreground italic">Not set</span>
                    )}
                  </td>

                  <td className="px-4 py-3">
                    {row.manager ? (
                      <Badge
                        variant="outline"
                        className={`text-xs font-medium px-2.5 py-0.5 rounded-full ${getManagerBadgeClass(row.manager)}`}
                      >
                        {row.manager}
                      </Badge>
                    ) : (
                      <span className="text-xs text-muted-foreground">—</span>
                    )}
                  </td>

                  <td className="px-4 py-3 whitespace-nowrap text-xs text-muted-foreground">
                    {formatSheetDate(row.lastActivityDate) || "—"}
                  </td>

                  <td className="px-4 py-3 min-w-[240px] max-w-[360px]">
                    {row.lastActivity ? (
                      <div
                        className={`rounded-md px-2.5 py-1.5 text-xs leading-relaxed whitespace-pre-wrap break-words ${
                          row.lastActivityUrgent
                            ? "bg-red-600 text-white font-medium"
                            : "bg-yellow-200/90 text-slate-950"
                        }`}
                      >
                        {row.lastActivity}
                      </div>
                    ) : (
                      <span className="text-xs text-muted-foreground italic">No activity recorded</span>
                    )}
                  </td>

                  <td className="px-4 py-3">
                    <Badge
                      variant="outline"
                      className={`inline-flex items-center gap-1.5 text-xs font-medium px-2.5 py-0.5 rounded-full ${getOverviewStatusBadgeClass(row.status)}`}
                    >
                      <span className={`h-1.5 w-1.5 rounded-full ${getStatusDotClass(row.status)}`} />
                      {getStatusLabel(row.status)}
                    </Badge>
                  </td>

                  <td className="px-4 py-3">
                    <Badge
                      variant="outline"
                      className={`text-xs font-medium px-2.5 py-0.5 rounded-full ${getPriorityBadgeClass(project.priority)}`}
                    >
                      {formatPriorityLabel(project.priority)}
                    </Badge>
                  </td>

                  <td className="px-4 py-3">
                    {row.category ? (
                      <Badge
                        variant="outline"
                        className={`text-xs font-medium px-2.5 py-0.5 rounded-full capitalize ${getCategoryBadgeClass(row.category)}`}
                      >
                        {row.category}
                      </Badge>
                    ) : (
                      <span className="text-xs text-muted-foreground">—</span>
                    )}
                  </td>

                  <td className="px-4 py-3">
                    {row.manufacturer ? (
                      <Badge
                        variant="outline"
                        className={`text-xs font-medium px-2.5 py-0.5 rounded-full ${getManufacturerBadgeClass(row.manufacturer)}`}
                      >
                        {row.manufacturer}
                      </Badge>
                    ) : (
                      <span className="text-xs text-muted-foreground">—</span>
                    )}
                  </td>

                  <td className="px-4 py-3">
                    <Badge
                      variant="outline"
                      className={`text-xs font-medium px-2.5 py-0.5 rounded-full ${getSocialMediaBadgeClass(row.socialMedia)}`}
                    >
                      {row.socialMedia}
                    </Badge>
                  </td>

                  <td className="px-4 py-3 whitespace-nowrap" onClick={(e) => e.stopPropagation()}>
                    {row.mobNumber ? (
                      <a
                        href={`tel:${row.mobNumber}`}
                        className="inline-flex items-center gap-1.5 text-xs font-mono text-foreground hover:text-primary transition-colors"
                      >
                        <Phone className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
                        {row.mobNumber}
                      </a>
                    ) : (
                      <span className="text-xs text-muted-foreground">—</span>
                    )}
                  </td>

                  <td className="px-3 py-3 text-right">
                    <ChevronRight className="h-4 w-4 text-muted-foreground/50 group-hover:text-primary group-hover:translate-x-0.5 transition-all inline-block" />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
