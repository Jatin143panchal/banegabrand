import { errorMessage } from "@/lib/errorMessage";
import { useState, useRef, useMemo } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { toast } from "sonner";
import { format, isBefore, isToday, startOfDay, eachDayOfInterval, subMonths, addMonths, isSameDay, startOfMonth, endOfMonth, getDay } from "date-fns";
import { Plus, Loader2, Edit, Eye, FolderKanban, UserCheck, ChevronRight, Save, Calendar as CalendarIcon } from "lucide-react";
import { type Project, type MyTaskRow, type ITTeamMember, getPriorityColor } from "@/lib/projectTasks";

export default function TaskCalendarView({ 
  tasks, 
  onTaskClick,
  itTeam = [],
  projects = [],
  lockedProjectId,
  onAddTask,
  onUpdateDueDate,
}: { 
  tasks: MyTaskRow[]; 
  onTaskClick?: (task: MyTaskRow) => void;
  itTeam?: ITTeamMember[];
  projects?: Project[];
  lockedProjectId?: string;
  onAddTask?: (data: {
    task_name: string;
    due_date: string;
    priority: string;
    assigned_to_email?: string | null;
    assigned_to_name?: string | null;
    project_id?: string;
    description?: string;
  }) => Promise<void> | void;
  onUpdateDueDate?: (taskId: string, dueDate: string) => Promise<void> | void;
}) {
  const [currentMonth, setCurrentMonth] = useState(new Date());
  const [selectedDate, setSelectedDate] = useState<Date | null>(() => startOfDay(new Date()));
  const [selectedClientId, setSelectedClientId] = useState<string>(lockedProjectId || "all");
  const [addTaskOpen, setAddTaskOpen] = useState(false);
  const [newTaskName, setNewTaskName] = useState("");
  const [newTaskPriority, setNewTaskPriority] = useState("medium");
  const [newTaskAssignee, setNewTaskAssignee] = useState("unassigned");
  const [newTaskProjectId, setNewTaskProjectId] = useState("");
  const [newTaskDescription, setNewTaskDescription] = useState("");
  const [adding, setAdding] = useState(false);
  const [editingDueDateId, setEditingDueDateId] = useState<string | null>(null);
  const [dueDateDraft, setDueDateDraft] = useState("");
  const [savingDueDate, setSavingDueDate] = useState(false);
  const dayClickTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Per-project calendar: selected project ke tasks hi dikhenge
  const tasksByDay = useMemo(() => {
    const byDay = new Map<number, MyTaskRow[]>();
    for (const task of tasks) {
      if (!task.due_date || (selectedClientId !== "all" && task.project_id !== selectedClientId)) continue;
      const day = startOfDay(new Date(task.due_date)).getTime();
      const group = byDay.get(day);
      if (group) group.push(task);
      else byDay.set(day, [task]);
    }
    return byDay;
  }, [tasks, selectedClientId]);

  // Task counts per project (for separate calendar cards)
  const projectCalendarList = (() => {
    const map = new Map<string, {
      id: string;
      name: string;
      brand: string | null;
      total: number;
      overdue: number;
      completed: number;
    }>();
    projects.forEach(p => {
      map.set(p.id, {
        id: p.id,
        name: p.name,
        brand: p.brand_name,
        total: 0,
        overdue: 0,
        completed: 0,
      });
    });
    tasks.forEach(t => {
      if (!t.project_id) return;
      if (!map.has(t.project_id)) {
        map.set(t.project_id, {
          id: t.project_id,
          name: t.projects?.name || "Unknown Project",
          brand: t.projects?.brand_name || null,
          total: 0,
          overdue: 0,
          completed: 0,
        });
      }
      const row = map.get(t.project_id)!;
      row.total += 1;
      if (t.status === "completed") row.completed += 1;
      if (
        t.due_date &&
        isBefore(new Date(t.due_date), startOfDay(new Date())) &&
        t.status !== "completed"
      ) {
        row.overdue += 1;
      }
    });
    return Array.from(map.values()).sort((a, b) => a.name.localeCompare(b.name));
  })();

  const selectedProjectMeta = selectedClientId === "all"
    ? null
    : projectCalendarList.find(p => p.id === selectedClientId) || null;

  const clientOptions = projectCalendarList.map(p => ({
    id: p.id,
    name: p.name + (p.brand ? ` (${p.brand})` : ""),
  }));

  const handleDaySingleClick = (day: Date) => {
    if (dayClickTimerRef.current) {
      clearTimeout(dayClickTimerRef.current);
      dayClickTimerRef.current = null;
    }
    // Delay so double-click can cancel single-click action
    dayClickTimerRef.current = setTimeout(() => {
      dayClickTimerRef.current = null;
      setSelectedDate(startOfDay(day));
      setCurrentMonth(day);
      setNewTaskName("");
      setNewTaskPriority("medium");
      setNewTaskAssignee("unassigned");
      setNewTaskProjectId(selectedClientId !== "all" ? selectedClientId : (projects[0]?.id || ""));
      setNewTaskDescription("");
      setAddTaskOpen(true);
    }, 250);
  };

  const handleDayDoubleClick = (day: Date) => {
    if (dayClickTimerRef.current) {
      clearTimeout(dayClickTimerRef.current);
      dayClickTimerRef.current = null;
    }
    setSelectedDate(startOfDay(day));
    setCurrentMonth(day);
    setAddTaskOpen(false);
  };

  const startEditDueDate = (task: MyTaskRow, day?: Date) => {
    if (day) {
      setSelectedDate(startOfDay(day));
      setCurrentMonth(day);
    } else if (task.due_date) {
      const d = startOfDay(new Date(task.due_date));
      setSelectedDate(d);
      setCurrentMonth(d);
    }
    setEditingDueDateId(task.id);
    setDueDateDraft(task.due_date ? format(new Date(task.due_date), "yyyy-MM-dd") : "");
  };

  const saveDueDate = async (taskId: string) => {
    if (!dueDateDraft || !onUpdateDueDate) {
      toast.error("Please select a due date");
      return;
    }
    setSavingDueDate(true);
    try {
      await onUpdateDueDate(taskId, dueDateDraft);
      setEditingDueDateId(null);
      setDueDateDraft("");
      const next = startOfDay(new Date(dueDateDraft));
      setSelectedDate(next);
      setCurrentMonth(next);
      toast.success(`Due date → ${format(next, "dd MMM yyyy")} ✓`);
    } catch (err: unknown) {
      toast.error(errorMessage(err, "Failed to update due date"));
    } finally {
      setSavingDueDate(false);
    }
  };

  const monthStart = startOfMonth(currentMonth);
  const monthEnd = endOfMonth(currentMonth);
  const days = eachDayOfInterval({ start: startOfDay(monthStart), end: startOfDay(monthEnd) });
  const firstDayOfMonth = getDay(monthStart);
  const dayNames = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

  const getTasksForDay = (date: Date) =>
    tasksByDay.get(startOfDay(date).getTime()) ?? [];

  const selectedDateTasks = selectedDate ? getTasksForDay(selectedDate) : [];

  const previousMonth = () => setCurrentMonth(subMonths(currentMonth, 1));
  const nextMonth = () => setCurrentMonth(addMonths(currentMonth, 1));
  const goToToday = () => {
    setCurrentMonth(new Date());
    setSelectedDate(new Date());
  };

  const openAddTask = () => {
    if (!selectedDate) {
      toast.error("Please select a date first");
      return;
    }
    setNewTaskName("");
    setNewTaskPriority("medium");
    setNewTaskAssignee("unassigned");
    setNewTaskProjectId(selectedClientId !== "all" ? selectedClientId : (projects[0]?.id || ""));
    setNewTaskDescription("");
    setAddTaskOpen(true);
  };

  const handleAddTask = async () => {
    if (!newTaskName.trim()) {
      toast.error("Task name is required");
      return;
    }
    if (!selectedDate) return;
    if (!newTaskProjectId) {
      toast.error("Please select a project");
      return;
    }

    setAdding(true);
    try {
      const member = itTeam.find(m => m.email === newTaskAssignee);
      await onAddTask?.({
        task_name: newTaskName.trim(),
        due_date: format(selectedDate, "yyyy-MM-dd"),
        priority: newTaskPriority,
        assigned_to_email: (newTaskAssignee && newTaskAssignee !== "unassigned") ? newTaskAssignee : null,
        assigned_to_name: member?.name || null,
        project_id: newTaskProjectId,
        description: newTaskDescription.trim() || undefined,
      });
      setAddTaskOpen(false);
      toast.success("Task added from calendar");
    } catch (e: unknown) {
      toast.error(errorMessage(e, "Failed to add task"));
    } finally {
      setAdding(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Project filter — dropdown (hidden when scoped to a single project) */}
      {!lockedProjectId && (
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-2 min-w-[260px] flex-1">
            <FolderKanban className="h-4 w-4 text-primary shrink-0" />
            <Label className="text-sm whitespace-nowrap">Project</Label>
            <Select
              value={selectedClientId}
              onValueChange={(v) => {
                setSelectedClientId(v);
                if (v !== "all") setNewTaskProjectId(v);
              }}
            >
              <SelectTrigger className="w-full max-w-md h-9">
                <SelectValue placeholder="Select project" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Projects ({tasks.length} tasks)</SelectItem>
                {projectCalendarList.map((p) => (
                  <SelectItem key={p.id} value={p.id}>
                    {p.name}
                    {p.brand ? ` (${p.brand})` : ""} — {p.total} tasks
                    {p.overdue > 0 ? ` · ${p.overdue} overdue` : ""}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          {selectedProjectMeta && (
            <Badge variant="outline" className="text-xs">
              Showing: {selectedProjectMeta.name}
              {selectedProjectMeta.brand ? ` (${selectedProjectMeta.brand})` : ""} — {selectedProjectMeta.total} tasks
            </Badge>
          )}
        </div>
      )}

      {/* Month nav + legend */}
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div className="flex items-center gap-3">
          <Button variant="outline" size="sm" onClick={previousMonth}>
            <ChevronRight className="h-4 w-4 rotate-180" />
          </Button>
          <h2 className="text-xl font-bold min-w-[180px] text-center">
            {format(currentMonth, "MMMM yyyy")}
          </h2>
          <Button variant="outline" size="sm" onClick={nextMonth}>
            <ChevronRight className="h-4 w-4" />
          </Button>
          <Button variant="outline" size="sm" onClick={goToToday}>Today</Button>
        </div>

        <div className="flex items-center gap-3 text-sm flex-wrap">
          <span className="flex items-center gap-1"><span className="h-3 w-3 rounded-full bg-red-500" /> Overdue</span>
          <span className="flex items-center gap-1"><span className="h-3 w-3 rounded-full bg-yellow-500" /> Today</span>
          <span className="flex items-center gap-1"><span className="h-3 w-3 rounded-full bg-blue-500" /> This Week</span>
          <span className="flex items-center gap-1"><span className="h-3 w-3 rounded-full bg-green-500" /> Later</span>
        </div>
      </div>

      <div className="rounded-lg border border-primary/30 bg-primary/5 px-3 py-2 text-sm text-muted-foreground">
        Select a project to filter tasks. Single click a date = Add Task · Double click a date = Open day · Double click a task = Open details
      </div>

      <Card>
        <CardContent className="p-4">
          <div className="grid grid-cols-7 gap-1">
            {dayNames.map(d => (
              <div key={d} className="text-center text-sm font-medium text-muted-foreground py-2">{d}</div>
            ))}
            {Array.from({ length: firstDayOfMonth }).map((_, i) => (
              <div key={`empty-${i}`} className="h-28 bg-muted/20 rounded-lg" />
            ))}
            {days.map(day => {
              const dayTasks = getTasksForDay(day);
              const isCurrentDay = isToday(day);
              const isSelected = selectedDate && isSameDay(day, selectedDate);
              const hasOverdue = dayTasks.some(t =>
                t.due_date && isBefore(new Date(t.due_date), startOfDay(new Date())) && t.status !== "completed"
              );

              let bg = "bg-background";
              if (hasOverdue) bg = "bg-red-50 border-red-200";
              else if (isCurrentDay && dayTasks.length) bg = "bg-yellow-50 border-yellow-200";
              else if (dayTasks.length) bg = "bg-green-50 border-green-200";

              return (
                <div
                  key={day.toISOString()}
                  className={`h-28 p-1 border rounded-lg cursor-pointer hover:shadow-md transition-all ${bg} ${
                    isSelected ? "ring-2 ring-primary" : ""
                  } ${isCurrentDay ? "ring-2 ring-primary/40" : ""}`}
                  onClick={() => handleDaySingleClick(day)}
                  onDoubleClick={(e) => {
                    e.preventDefault();
                    handleDayDoubleClick(day);
                  }}
                  title="Single click: Add Task · Double click: Open day"
                >
                  <div className="flex items-center justify-between">
                    <span className={`text-sm font-medium ${isCurrentDay ? "text-primary" : ""}`}>
                      {format(day, "d")}
                    </span>
                    {dayTasks.length > 0 && (
                      <Badge variant="outline" className="text-[10px] px-1.5">{dayTasks.length}</Badge>
                    )}
                  </div>
                  <div className="mt-1 space-y-0.5 overflow-y-auto max-h-16">
                    {dayTasks.slice(0, 3).map(task => {
                      const overdue = task.due_date &&
                        isBefore(new Date(task.due_date), startOfDay(new Date())) &&
                        task.status !== "completed";
                      return (
                        <div
                          key={task.id}
                          className="text-[10px] truncate px-1 py-0.5 rounded cursor-pointer hover:ring-1 hover:ring-primary flex items-center gap-0.5"
                          style={{
                            backgroundColor: overdue ? "#fecaca" :
                              task.priority === "urgent" ? "#fca5a5" :
                              task.priority === "high" ? "#fdba74" :
                              task.priority === "medium" ? "#93c5fd" : "#d1d5db"
                          }}
                          onClick={e => {
                            e.stopPropagation();
                            // Single click task → edit due date
                            startEditDueDate(task, day);
                          }}
                          onDoubleClick={e => {
                            e.stopPropagation();
                            e.preventDefault();
                            // Double click task → open task detail
                            setSelectedDate(startOfDay(day));
                            onTaskClick?.(task);
                          }}
                          title="Single click: Edit due date · Double click: Open task"
                        >
                          <Edit className="h-2.5 w-2.5 shrink-0 opacity-70" />
                          <span className="truncate">{task.task_name}</span>
                        </div>
                      );
                    })}
                    {dayTasks.length > 3 && (
                      <div className="text-[10px] text-muted-foreground text-center">
                        +{dayTasks.length - 3} more
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </CardContent>
      </Card>

      {/* Selected Date Panel */}
      {selectedDate && (
        <Card>
          <CardHeader className="pb-3">
            <div className="flex items-center justify-between flex-wrap gap-2">
              <CardTitle className="text-lg flex items-center gap-2">
                <CalendarIcon className="h-5 w-5" />
                Tasks for {format(selectedDate, "dd MMM yyyy")}
                <Badge variant="outline">{selectedDateTasks.length}</Badge>
              </CardTitle>
              <Button size="sm" onClick={openAddTask}>
                <Plus className="h-4 w-4 mr-1" /> Add Task
              </Button>
            </div>
          </CardHeader>
          <CardContent>
            {selectedDateTasks.length === 0 ? (
              <p className="text-sm text-muted-foreground text-center py-6">
                No tasks on this date. Click “Add Task”.
              </p>
            ) : (
              <div className="space-y-2">
                {selectedDateTasks.map(task => {
                  const isOverdue = task.due_date &&
                    isBefore(new Date(task.due_date), startOfDay(new Date())) &&
                    task.status !== "completed";
                  const isEditingDue = editingDueDateId === task.id;
                  return (
                    <div
                      key={task.id}
                      className="border rounded-lg hover:bg-muted/30 overflow-hidden"
                    >
                      <div className="flex items-center justify-between gap-3 p-3">
                        <div
                          className="flex-1 min-w-0 cursor-pointer"
                          onClick={() => onTaskClick?.(task)}
                        >
                          <p className="font-medium">{task.task_name}</p>
                          <p className="text-sm text-muted-foreground">{task.projects?.name}</p>
                        </div>
                        <div className="flex items-center gap-2 flex-wrap shrink-0">
                          {task.assigned_to_name && (
                            <span className="text-xs text-indigo-600 flex items-center gap-1">
                              <UserCheck className="h-3 w-3" /> {task.assigned_to_name}
                            </span>
                          )}
                          <Badge variant="outline" className={`text-xs ${getPriorityColor(task.priority)}`}>
                            {task.priority?.toUpperCase() || "MEDIUM"}
                          </Badge>
                          {isOverdue && <Badge variant="destructive" className="text-xs">Overdue</Badge>}
                          <Button
                            size="sm"
                            variant={isEditingDue ? "default" : "outline"}
                            className="h-8 text-xs border-primary text-primary"
                            onClick={(e) => {
                              e.stopPropagation();
                              if (isEditingDue) {
                                setEditingDueDateId(null);
                                setDueDateDraft("");
                              } else {
                                startEditDueDate(task);
                              }
                            }}
                            title="Edit due date"
                          >
                            <Edit className="h-3 w-3 mr-1" />
                            Edit Due Date
                          </Button>
                          <Button
                            size="sm"
                            variant="ghost"
                            className="h-8 text-xs"
                            onClick={(e) => {
                              e.stopPropagation();
                              onTaskClick?.(task);
                            }}
                            title="Task detail"
                          >
                            <Eye className="h-3 w-3" />
                          </Button>
                        </div>
                      </div>
                      {isEditingDue && (
                        <div
                          className="px-3 pb-3 pt-0 border-t bg-primary/5"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <div className="flex flex-wrap items-end gap-2 pt-3">
                            <div className="grid gap-1">
                              <Label className="text-xs font-medium">New Due Date *</Label>
                              <Input
                                type="date"
                                value={dueDateDraft}
                                onChange={(e) => setDueDateDraft(e.target.value)}
                                className="h-9 w-44 text-sm"
                                autoFocus
                              />
                            </div>
                            <Button
                              size="sm"
                              className="h-9"
                              disabled={savingDueDate || !dueDateDraft}
                              onClick={() => saveDueDate(task.id)}
                            >
                              {savingDueDate ? (
                                <Loader2 className="h-3.5 w-3.5 mr-1 animate-spin" />
                              ) : (
                                <Save className="h-3.5 w-3.5 mr-1" />
                              )}
                              Save Due Date
                            </Button>
                            <Button
                              size="sm"
                              variant="outline"
                              className="h-9"
                              onClick={() => {
                                setEditingDueDateId(null);
                                setDueDateDraft("");
                              }}
                            >
                              Cancel
                            </Button>
                          </div>
                          <p className="text-[11px] text-muted-foreground mt-2">
                            Pick a new date and click <strong>Save Due Date</strong>. The task will move to that date.
                          </p>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {/* Add Task Dialog */}
      <Dialog open={addTaskOpen} onOpenChange={setAddTaskOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Plus className="h-5 w-5 text-primary" />
              Add Task — {selectedDate && format(selectedDate, "dd MMM yyyy")}
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <div className="grid gap-2">
              <Label>Task Name *</Label>
              <Input
                value={newTaskName}
                onChange={e => setNewTaskName(e.target.value)}
                placeholder="Task ka naam..."
                onKeyDown={e => e.key === "Enter" && handleAddTask()}
              />
            </div>
            <div className="grid gap-2">
              <Label>Project *</Label>
              <Select value={newTaskProjectId} onValueChange={setNewTaskProjectId}>
                <SelectTrigger><SelectValue placeholder="Select project" /></SelectTrigger>
                <SelectContent>
                  {projects.map(p => (
                    <SelectItem key={p.id} value={p.id}>
                      {p.name} {p.brand_name ? `(${p.brand_name})` : ""}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="grid gap-2">
                <Label>Priority</Label>
                <Select value={newTaskPriority} onValueChange={setNewTaskPriority}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="low">🟢 Low</SelectItem>
                    <SelectItem value="medium">🟡 Medium</SelectItem>
                    <SelectItem value="high">🟠 High</SelectItem>
                    <SelectItem value="urgent">🔴 Urgent</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="grid gap-2">
                <Label>Assign To</Label>
                <Select value={newTaskAssignee} onValueChange={setNewTaskAssignee}>
                  <SelectTrigger><SelectValue placeholder="Unassigned" /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="unassigned">Unassigned</SelectItem>
                    {itTeam.map(m => (
                      <SelectItem key={m.id} value={m.email}>{m.name}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="grid gap-2">
              <Label>Description (optional)</Label>
              <Textarea
                rows={2}
                value={newTaskDescription}
                onChange={e => setNewTaskDescription(e.target.value)}
                placeholder="Extra details..."
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setAddTaskOpen(false)}>Cancel</Button>
            <Button onClick={handleAddTask} disabled={adding || !newTaskName.trim() || !newTaskProjectId}>
              {adding ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <Plus className="h-4 w-4 mr-1" />}
              Add Task
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
