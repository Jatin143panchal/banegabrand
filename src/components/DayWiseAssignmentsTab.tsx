import { useMemo, useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  buildDayWiseAssignments,
  formatDayLabel,
  getOffsetIstDateKey,
  type EmployeeDayBucket,
} from "@/lib/dayWiseAssignments";
import { crmToday } from "@/lib/followups";
import {
  formatCurrency,
  formatStageLabel,
  getStageConfig,
  safeFormatDate,
  type DbLead,
} from "@/lib/leadConstants";
import { CalendarDays, Download, Eye, Phone, Users, CheckCircle2, CalendarClock } from "lucide-react";
import { toast } from "sonner";

interface DayWiseAssignmentsTabProps {
  leads: DbLead[];
  profiles: { user_id: string; display_name: string | null; email?: string | null }[];
  getProfileName: (userId: string | null) => string;
  onOpenLead: (lead: DbLead) => void;
  onFilterEmployeeLeads?: (userId: string) => void;
}

type DatePreset = "today" | "yesterday" | "7d" | "30d" | "all";

export function DayWiseAssignmentsTab({
  leads,
  profiles,
  getProfileName,
  onOpenLead,
  onFilterEmployeeLeads,
}: DayWiseAssignmentsTabProps) {
  const todayKey = crmToday();
  const [preset, setPreset] = useState<DatePreset>("today");
  const [customFrom, setCustomFrom] = useState(todayKey);
  const [customTo, setCustomTo] = useState(todayKey);
  const [selectedEmployee, setSelectedEmployee] = useState("all");
  const [drilldown, setDrilldown] = useState<{ dateKey: string; bucket: EmployeeDayBucket } | null>(null);

  const applyPreset = (next: DatePreset) => {
    setPreset(next);
    if (next === "today") {
      setCustomFrom(todayKey);
      setCustomTo(todayKey);
    } else if (next === "yesterday") {
      const yest = getOffsetIstDateKey(-1);
      setCustomFrom(yest);
      setCustomTo(yest);
    } else if (next === "7d") {
      setCustomFrom(getOffsetIstDateKey(-6));
      setCustomTo(todayKey);
    } else if (next === "30d") {
      setCustomFrom(getOffsetIstDateKey(-29));
      setCustomTo(todayKey);
    } else {
      setCustomFrom("");
      setCustomTo("");
    }
  };

  const summary = useMemo(
    () =>
      buildDayWiseAssignments(leads, {
        fromDate: customFrom || undefined,
        toDate: customTo || undefined,
        employeeId: selectedEmployee,
        todayKey,
      }),
    [leads, customFrom, customTo, selectedEmployee, todayKey],
  );

  const exportDayWiseExcel = async () => {
    if (summary.days.length === 0) {
      toast.error("No assigned leads found in the selected range");
      return;
    }
    const XLSX = await import("xlsx");
    const summaryRows = summary.days.flatMap((day) =>
      day.employees.map((emp) => ({
        "Assign Date": day.dateKey,
        Employee: getProfileName(emp.userId),
        "Leads Assigned": emp.count,
        Converted: emp.convertedCount,
        "Due Follow-ups": emp.dueFollowupCount,
        "Stage Breakdown": Object.entries(emp.stageCounts)
          .map(([k, v]) => `${formatStageLabel(k)}: ${v}`)
          .join(", "),
      })),
    );
    const detailRows = summary.days.flatMap((day) =>
      day.employees.flatMap((emp) =>
        emp.leads.map((lead) => ({
          "Assign Date": day.dateKey,
          Employee: getProfileName(emp.userId),
          "Lead Name": lead.name,
          Phone: lead.phone || "",
          Company: lead.company || "",
          Stage: formatStageLabel(lead.stage),
          Temperature: lead.temperature || "warm",
          "Next Call Date": lead.next_call_date ? lead.next_call_date.slice(0, 10) : "",
          Value: lead.value || 0,
        })),
      ),
    );
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(summaryRows), "Day-Wise Summary");
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(detailRows), "Assigned Leads");
    XLSX.writeFile(wb, `day_wise_lead_assignments_${todayKey}.xlsx`);
    toast.success(`Exported ${summary.totalAssigned} assigned lead(s)`);
  };

  return (
    <div className="space-y-4">
      {/* Top KPI Summary */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardContent className="p-4 flex items-center justify-between">
            <div>
              <p className="text-xs text-muted-foreground">Assigned in Range</p>
              <p className="text-2xl font-bold tabular-nums">{summary.totalAssigned}</p>
            </div>
            <CalendarDays className="h-5 w-5 text-primary" />
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4 flex items-center justify-between">
            <div>
              <p className="text-xs text-muted-foreground">Assigned Today</p>
              <p className="text-2xl font-bold tabular-nums text-emerald-600">{summary.todayAssigned}</p>
            </div>
            <CheckCircle2 className="h-5 w-5 text-emerald-600" />
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4 flex items-center justify-between">
            <div>
              <p className="text-xs text-muted-foreground">Assigned Yesterday</p>
              <p className="text-2xl font-bold tabular-nums">{summary.yesterdayAssigned}</p>
            </div>
            <CalendarClock className="h-5 w-5 text-orange-500" />
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4 flex items-center justify-between">
            <div>
              <p className="text-xs text-muted-foreground">Active Employees</p>
              <p className="text-2xl font-bold tabular-nums">{summary.activeEmployeeCount}</p>
            </div>
            <Users className="h-5 w-5 text-blue-600" />
          </CardContent>
        </Card>
      </div>

      {/* Filters & Controls */}
      <Card>
        <CardHeader className="pb-3 border-b">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <CardTitle className="text-base">Day-Wise Lead Assignment Tracker</CardTitle>
              <p className="text-xs text-muted-foreground">
                See exact counts of who received how many leads on each date, and inspect the assigned lead list.
              </p>
            </div>
            <Button variant="outline" size="sm" onClick={() => void exportDayWiseExcel()}>
              <Download className="mr-1.5 h-3.5 w-3.5" />
              Export Day-Wise Report
            </Button>
          </div>

          <div className="flex flex-wrap items-end gap-3 pt-3">
            <div className="flex flex-wrap gap-1.5">
              {([
                ["today", "Today"],
                ["yesterday", "Yesterday"],
                ["7d", "Last 7 Days"],
                ["30d", "Last 30 Days"],
                ["all", "All Time"],
              ] as const).map(([key, label]) => (
                <Button
                  key={key}
                  type="button"
                  size="sm"
                  variant={preset === key ? "default" : "outline"}
                  className="h-8 text-xs"
                  onClick={() => applyPreset(key)}
                >
                  {label}
                </Button>
              ))}
            </div>

            <div className="grid gap-1">
              <Label htmlFor="dw-from" className="text-[11px] text-muted-foreground">From</Label>
              <Input
                id="dw-from"
                type="date"
                className="h-8 text-xs w-[140px]"
                value={customFrom}
                onChange={(e) => {
                  setPreset("all");
                  setCustomFrom(e.target.value);
                }}
              />
            </div>

            <div className="grid gap-1">
              <Label htmlFor="dw-to" className="text-[11px] text-muted-foreground">To</Label>
              <Input
                id="dw-to"
                type="date"
                className="h-8 text-xs w-[140px]"
                value={customTo}
                onChange={(e) => {
                  setPreset("all");
                  setCustomTo(e.target.value);
                }}
              />
            </div>

            <div className="grid gap-1">
              <Label htmlFor="dw-emp" className="text-[11px] text-muted-foreground">Employee</Label>
              <Select value={selectedEmployee} onValueChange={setSelectedEmployee}>
                <SelectTrigger id="dw-emp" className="h-8 text-xs w-[190px]">
                  <SelectValue placeholder="All Employees" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Employees</SelectItem>
                  {profiles.map((p) => (
                    <SelectItem key={p.user_id} value={p.user_id}>
                      {p.display_name || p.email || "Employee"}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
        </CardHeader>

        <CardContent className="p-4 space-y-5">
          {/* Employee Totals Overview */}
          {summary.employeeTotals.length > 0 && (
            <div className="rounded-lg border bg-muted/20 p-3">
              <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-2">
                Employee Totals (Selected Range)
              </p>
              <div className="flex flex-wrap gap-2">
                {summary.employeeTotals.map((emp) => (
                  <button
                    key={emp.userId}
                    type="button"
                    onClick={() =>
                      setSelectedEmployee((prev) => (prev === emp.userId ? "all" : emp.userId))
                    }
                    className={`flex items-center gap-2 rounded-lg border px-3 py-1.5 text-xs transition-colors ${
                      selectedEmployee === emp.userId
                        ? "border-primary bg-primary/10 text-primary font-semibold"
                        : "bg-card hover:bg-muted/40"
                    }`}
                  >
                    <span>{getProfileName(emp.userId)}</span>
                    <Badge variant="default" className="h-5 px-1.5 text-[11px] tabular-nums">
                      {emp.total}
                    </Badge>
                    {emp.today > 0 && (
                      <span className="text-[10px] text-emerald-600 font-medium">
                        +{emp.today} today
                      </span>
                    )}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Day-by-Day Breakdown */}
          {summary.days.length === 0 ? (
            <p className="text-sm text-muted-foreground text-center py-10">
              No assigned leads found for the selected date range and employee filter.
            </p>
          ) : (
            <div className="space-y-4">
              {summary.days.map((day) => (
                <div key={day.dateKey} className="rounded-lg border overflow-hidden">
                  <div className="flex flex-wrap items-center justify-between gap-2 bg-muted/40 px-4 py-2.5 border-b">
                    <div className="flex items-center gap-2">
                      <CalendarDays className="h-4 w-4 text-primary" />
                      <span className="font-semibold text-sm">{formatDayLabel(day.dateKey, todayKey)}</span>
                    </div>
                    <Badge variant="secondary" className="tabular-nums">
                      {day.totalAssigned} lead{day.totalAssigned === 1 ? "" : "s"} assigned
                    </Badge>
                  </div>
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Employee</TableHead>
                        <TableHead>Leads Assigned</TableHead>
                        <TableHead>Stage Breakdown</TableHead>
                        <TableHead>Due Follow-ups</TableHead>
                        <TableHead>Converted</TableHead>
                        <TableHead className="text-right">Action</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {day.employees.map((emp) => (
                        <TableRow key={`${day.dateKey}-${emp.userId}`}>
                          <TableCell className="font-medium text-sm">
                            {getProfileName(emp.userId)}
                          </TableCell>
                          <TableCell>
                            <Badge variant="default" className="tabular-nums">
                              {emp.count}
                            </Badge>
                          </TableCell>
                          <TableCell>
                            <div className="flex flex-wrap gap-1">
                              {Object.entries(emp.stageCounts).map(([stage, count]) => {
                                const cfg = getStageConfig(stage);
                                return (
                                  <span
                                    key={stage}
                                    className="text-[11px] px-1.5 py-0.5 rounded border font-medium"
                                    style={
                                      cfg
                                        ? { color: cfg.color, background: cfg.bg, borderColor: `${cfg.color}30` }
                                        : undefined
                                    }
                                  >
                                    {formatStageLabel(stage)}: {count}
                                  </span>
                                );
                              })}
                            </div>
                          </TableCell>
                          <TableCell className="text-xs tabular-nums">
                            {emp.dueFollowupCount > 0 ? (
                              <Badge variant="destructive" className="text-[11px]">{emp.dueFollowupCount} due</Badge>
                            ) : (
                              <span className="text-muted-foreground">0</span>
                            )}
                          </TableCell>
                          <TableCell className="text-xs tabular-nums">
                            {emp.convertedCount > 0 ? (
                              <Badge variant="secondary" className="text-emerald-700 bg-emerald-50 border-emerald-200">
                                {emp.convertedCount}
                              </Badge>
                            ) : (
                              <span className="text-muted-foreground">0</span>
                            )}
                          </TableCell>
                          <TableCell className="text-right">
                            <div className="flex items-center justify-end gap-1.5">
                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                className="h-7 text-xs"
                                onClick={() => setDrilldown({ dateKey: day.dateKey, bucket: emp })}
                              >
                                <Eye className="mr-1 h-3 w-3" />
                                View Leads ({emp.count})
                              </Button>
                              {onFilterEmployeeLeads && (
                                <Button
                                  type="button"
                                  size="sm"
                                  variant="ghost"
                                  className="h-7 text-xs"
                                  onClick={() => onFilterEmployeeLeads(emp.userId)}
                                >
                                  Open All
                                </Button>
                              )}
                            </div>
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Drill-down Modal showing exact leads assigned on that day to that employee */}
      <Dialog open={!!drilldown} onOpenChange={(v) => { if (!v) setDrilldown(null); }}>
        <DialogContent className="max-w-3xl max-h-[85vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="flex flex-wrap items-center justify-between gap-2 pr-6">
              <span>
                {drilldown ? `${getProfileName(drilldown.bucket.userId)} — ${formatDayLabel(drilldown.dateKey, todayKey)}` : ""}
              </span>
              {drilldown && (
                <Badge variant="default">{drilldown.bucket.count} assigned leads</Badge>
              )}
            </DialogTitle>
          </DialogHeader>
          {drilldown && (
            <div className="rounded-md border overflow-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Lead Name</TableHead>
                    <TableHead>Phone</TableHead>
                    <TableHead>Stage</TableHead>
                    <TableHead>Value</TableHead>
                    <TableHead>Assigned At</TableHead>
                    <TableHead className="text-right">Open</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {drilldown.bucket.leads.map((lead) => (
                    <TableRow key={lead.id}>
                      <TableCell>
                        <p className="font-medium text-sm">{lead.name}</p>
                        {lead.company && <p className="text-xs text-muted-foreground">{lead.company}</p>}
                      </TableCell>
                      <TableCell className="text-xs">
                        {lead.phone ? (
                          <a href={`tel:${lead.phone}`} className="text-primary hover:underline inline-flex items-center gap-1">
                            <Phone className="h-3 w-3" />
                            {lead.phone}
                          </a>
                        ) : "-"}
                      </TableCell>
                      <TableCell className="text-xs">{formatStageLabel(lead.stage)}</TableCell>
                      <TableCell className="text-xs tabular-nums">{formatCurrency(lead.value || 0)}</TableCell>
                      <TableCell className="text-xs text-muted-foreground">
                        {safeFormatDate(lead.assign_date || lead.created_at, "dd MMM, hh:mm a")}
                      </TableCell>
                      <TableCell className="text-right">
                        <Button
                          type="button"
                          size="sm"
                          variant="secondary"
                          className="h-7 text-xs"
                          onClick={() => {
                            setDrilldown(null);
                            onOpenLead(lead);
                          }}
                        >
                          Details
                        </Button>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
