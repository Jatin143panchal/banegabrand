import { useConfirm } from "@/components/ConfirmDialog";
import { useState, useEffect } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Separator } from "@/components/ui/separator";
import { toast } from "sonner";
import { format, isBefore, startOfDay, differenceInDays } from "date-fns";
import { Plus, Loader2, Trash2, Edit, Mail, UserCheck, Building2, Send, RefreshCw, Save, StickyNote, MapPin, PhoneCall, ListChecks, ChevronDown, History, UserCog, Clock as ClockIcon, Calendar as CalendarIcon } from "lucide-react";
import { type ProjectNote, type MyTaskRow, type TaskRemark, type ITTeamMember } from "@/lib/projectTasks";

interface TaskDetailDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  task: MyTaskRow | null;
  itTeam: ITTeamMember[];
  remarks: TaskRemark[];
  projectNote: ProjectNote | null;
  currentUserEmail: string;
  onStatusChange: (taskId: string, status: string) => void;
  onAssign: (taskId: string, email: string, name: string) => void;
  onAddRemark: (taskId: string, remark: string) => void;
  onDeleteTask: (taskId: string) => void;
  onSaveProjectNote: (projectId: string, content: string) => void;
  onFetchRemarks: (taskId: string) => void;
  remarksLoading: boolean;
  savingRemark: boolean;
  projectNoteLoading: boolean;
}

export default function TaskDetailDialog({
  open,
  onOpenChange,
  task,
  itTeam,
  remarks,
  projectNote,
  currentUserEmail,
  onStatusChange,
  onAssign,
  onAddRemark,
  onDeleteTask,
  onSaveProjectNote,
  onFetchRemarks,
  remarksLoading,
  savingRemark,
  projectNoteLoading,
}: TaskDetailDialogProps) {
  const [newRemark, setNewRemark] = useState("");
  const [editingProjectNote, setEditingProjectNote] = useState(false);
  const [projectNoteContent, setProjectNoteContent] = useState(projectNote?.content || "");
  const [showRemarksHistory, setShowRemarksHistory] = useState(true);
  const confirmAction = useConfirm();

  useEffect(() => {
    if (task) {
      setProjectNoteContent(projectNote?.content || "");
      setEditingProjectNote(false);
      setNewRemark("");
    }
  }, [task, projectNote]);

  if (!task) return null;

  const isOverdue = task.due_date && 
    isBefore(new Date(task.due_date), startOfDay(new Date())) && 
    task.status !== "completed";

  const priorityColors: Record<string, string> = {
    urgent: "bg-red-100 text-red-700 border-red-200",
    high: "bg-orange-100 text-orange-700 border-orange-200",
    medium: "bg-blue-100 text-blue-700 border-blue-200",
    low: "bg-gray-100 text-gray-700 border-gray-200"
  };

  const statusColors: Record<string, string> = {
    not_started: "bg-gray-100 text-gray-700 border-gray-200",
    in_progress: "bg-blue-100 text-blue-700 border-blue-200",
    review: "bg-yellow-100 text-yellow-700 border-yellow-200",
    completed: "bg-green-100 text-green-700 border-green-200",
    blocked: "bg-red-100 text-red-700 border-red-200"
  };

  const statusOptions = [
    { value: "not_started", label: "Not Started" },
    { value: "in_progress", label: "In Progress" },
    { value: "review", label: "Review" },
    { value: "completed", label: "Completed" },
    { value: "blocked", label: "Blocked" }
  ];

  const handleAddRemark = () => {
    if (!newRemark.trim()) {
      toast.error("Please enter your update");
      return;
    }
    onAddRemark(task.id, newRemark.trim());
    setNewRemark("");
  };

  const handleSaveProjectNote = () => {
    if (!projectNoteContent.trim()) {
      toast.error("Please enter project update");
      return;
    }
    onSaveProjectNote(task.project_id, projectNoteContent.trim());
    setEditingProjectNote(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-4xl max-h-[90vh] h-[90vh] flex flex-col p-0 gap-0 overflow-hidden">
        <DialogHeader className="px-6 py-4 border-b shrink-0">
          <div className="flex items-start justify-between">
            <div className="flex-1 min-w-0">
              <DialogTitle className="text-xl font-bold flex items-center gap-3 flex-wrap">
                {task.task_name}
                <Badge 
                  variant="outline" 
                  className={`${priorityColors[task.priority] || priorityColors.medium} text-xs`}
                >
                  {task.priority?.toUpperCase() || "MEDIUM"}
                </Badge>
                {isOverdue && (
                  <Badge variant="destructive" className="text-xs animate-pulse">
                    ⚠️ OVERDUE
                  </Badge>
                )}
              </DialogTitle>
              <div className="text-sm text-muted-foreground mt-1 flex items-center gap-2 flex-wrap">
                <span>{task.projects?.name}</span>
                {task.projects?.brand_name && <span>• {task.projects.brand_name}</span>}
                {(task.assigned_at || task.created_at) && (
                  <span className="inline-flex items-center gap-1">
                    • <ClockIcon className="h-3 w-3" />
                    Assigned: {format(new Date(task.assigned_at || task.created_at!), "dd MMM yyyy, hh:mm a")}
                  </span>
                )}
              </div>
            </div>
            <Button 
              variant="ghost" 
              size="icon" 
              className="shrink-0 text-destructive hover:bg-destructive/10"
              onClick={async () => {
                const ok = await confirmAction({
                  title: "Delete this task?",
                  description: `Remove "${task.task_name}"?`,
                  confirmLabel: "Delete Task",
                  destructive: true,
                });
                if (ok) {
                  onDeleteTask(task.id);
                  onOpenChange(false);
                }
              }}
            >
              <Trash2 className="h-4 w-4" />
            </Button>
          </div>
        </DialogHeader>

        <div className="flex-1 overflow-y-auto px-6 py-4 min-h-0">
          <div className="space-y-6">
            {/* Task Details Grid */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className="space-y-2">
                <Label className="text-xs text-muted-foreground">Status</Label>
                <Select 
                  value={task.status} 
                  onValueChange={(v) => onStatusChange(task.id, v)}
                >
                  <SelectTrigger className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {statusOptions.map(opt => (
                      <SelectItem key={opt.value} value={opt.value}>
                        <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${statusColors[opt.value]}`}>
                          {opt.label}
                        </span>
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-2">
                <Label className="text-xs text-muted-foreground flex items-center gap-1">
                  <UserCog className="h-3 w-3" /> Assign To
                </Label>
                <Select 
                  value={task.assigned_to_email || "unassigned"} 
                  onValueChange={(v) => {
                    const member = itTeam.find(m => m.email === v);
                    if (member) {
                      onAssign(task.id, member.email, member.name);
                    }
                  }}
                >
                  <SelectTrigger className="w-full">
                    <SelectValue placeholder="Unassigned" />
                  </SelectTrigger>
                  <SelectContent>
                    {itTeam.map(member => (
                      <SelectItem key={member.id} value={member.email}>
                        {member.name} ({member.email})
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-2">
                <Label className="text-xs text-muted-foreground flex items-center gap-1">
                  <CalendarIcon className="h-3 w-3" /> Due Date
                </Label>
                <div className="flex items-center gap-2">
                  <span className={`text-sm font-medium ${isOverdue ? "text-red-600" : ""}`}>
                    {task.due_date ? format(new Date(task.due_date), "dd MMM yyyy") : "No due date"}
                  </span>
                  {task.due_date && task.status !== "completed" && (
                    <Badge variant="outline" className="text-xs">
                      {differenceInDays(new Date(task.due_date), new Date())} days left
                    </Badge>
                  )}
                </div>
              </div>
            </div>

            {/* Description */}
            {task.description && (
              <div className="space-y-2">
                <Label className="text-xs text-muted-foreground">Description</Label>
                <div className="p-3 bg-muted/50 rounded-lg">
                  <p className="text-sm whitespace-pre-wrap">{task.description}</p>
                </div>
              </div>
            )}

            {/* Client Details */}
            {task.projects && (
              <div className="space-y-2">
                <Label className="text-xs text-muted-foreground flex items-center gap-2">
                  <Building2 className="h-4 w-4" />
                  Client Details
                </Label>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3 bg-blue-50/50 rounded-lg border border-blue-100">
                  <div className="flex items-center gap-2">
                    <UserCheck className="h-4 w-4 text-blue-500" />
                    <div>
                      <p className="text-xs text-muted-foreground">Client</p>
                      <p className="text-sm font-medium">{task.projects.name}</p>
                    </div>
                  </div>
                  {task.projects.client_phone && (
                    <div className="flex items-center gap-2">
                      <PhoneCall className="h-4 w-4 text-blue-500" />
                      <div>
                        <p className="text-xs text-muted-foreground">Phone</p>
                        <p className="text-sm font-medium">{task.projects.client_phone}</p>
                      </div>
                    </div>
                  )}
                  {task.projects.client_email && (
                    <div className="flex items-center gap-2">
                      <Mail className="h-4 w-4 text-blue-500" />
                      <div>
                        <p className="text-xs text-muted-foreground">Email</p>
                        <p className="text-sm font-medium">{task.projects.client_email}</p>
                      </div>
                    </div>
                  )}
                  {task.projects.client_address && (
                    <div className="flex items-center gap-2 col-span-full">
                      <MapPin className="h-4 w-4 text-blue-500" />
                      <div>
                        <p className="text-xs text-muted-foreground">Address</p>
                        <p className="text-sm font-medium">{task.projects.client_address}</p>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            )}

            <Separator />

            {/* Project Note / Update Section */}
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <Label className="text-xs text-muted-foreground flex items-center gap-2">
                  <StickyNote className="h-4 w-4" />
                  Project Update (visible to whole team)
                </Label>
                {!editingProjectNote && (
                  <Button 
                    variant="ghost" 
                    size="sm" 
                    className="h-7 text-xs"
                    onClick={() => setEditingProjectNote(true)}
                  >
                    <Edit className="h-3 w-3 mr-1" />
                    Edit
                  </Button>
                )}
              </div>
              
              {projectNoteLoading ? (
                <div className="flex justify-center py-4">
                  <Loader2 className="h-5 w-5 animate-spin" />
                </div>
              ) : editingProjectNote ? (
                <div className="space-y-2">
                  <Textarea
                    value={projectNoteContent}
                    onChange={(e) => setProjectNoteContent(e.target.value)}
                    rows={3}
                    placeholder="What's happening in this project? Share updates with the team..."
                    className="text-sm"
                  />
                  <div className="flex gap-2">
                    <Button size="sm" onClick={handleSaveProjectNote}>
                      <Save className="h-3 w-3 mr-1" />
                      Save
                    </Button>
                    <Button 
                      size="sm" 
                      variant="outline" 
                      onClick={() => {
                        setEditingProjectNote(false);
                        setProjectNoteContent(projectNote?.content || "");
                      }}
                    >
                      Cancel
                    </Button>
                  </div>
                </div>
              ) : (
                <div className="p-3 bg-blue-50/50 rounded-lg border border-blue-100">
                  <p className="text-sm whitespace-pre-wrap">
                    {projectNote?.content || "No project update yet. Click Edit to add one."}
                  </p>
                  {projectNote?.updated_at && (
                    <p className="text-xs text-muted-foreground mt-2">
                      Last updated: {format(new Date(projectNote.updated_at), "dd MMM yyyy, hh:mm a")}
                    </p>
                  )}
                </div>
              )}
            </div>

            <Separator />

            {/* Remarks / History Section */}
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <button 
                  onClick={() => setShowRemarksHistory(!showRemarksHistory)}
                  className="flex items-center gap-2 hover:opacity-70"
                >
                  <Label className="text-xs text-muted-foreground flex items-center gap-2 cursor-pointer">
                    <History className="h-4 w-4" />
                    Update History
                  </Label>
                  <Badge variant="outline" className="text-xs">
                    {remarks.length}
                  </Badge>
                  <ChevronDown className={`h-4 w-4 transition-transform ${showRemarksHistory ? "rotate-180" : ""}`} />
                </button>
                <Button 
                  variant="ghost" 
                  size="sm" 
                  className="h-7 text-xs"
                  onClick={() => onFetchRemarks(task.id)}
                >
                  <RefreshCw className="h-3 w-3 mr-1" />
                  Refresh
                </Button>
              </div>

              {showRemarksHistory && (
                <>
                  {remarksLoading ? (
                    <div className="flex justify-center py-4">
                      <Loader2 className="h-5 w-5 animate-spin" />
                    </div>
                  ) : (
                    <div className="space-y-3 max-h-64 overflow-y-auto">
                      {remarks.map((remark) => (
                        <div 
                          key={remark.id} 
                          className="p-3 bg-muted/30 rounded-lg border border-muted"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <p className="text-sm whitespace-pre-wrap flex-1">{remark.remark}</p>
                            {remark.created_by_email === currentUserEmail && (
                              <Badge variant="outline" className="text-xs shrink-0">You</Badge>
                            )}
                          </div>
                          <div className="flex items-center gap-3 mt-2 text-xs text-muted-foreground">
                            <span className="flex items-center gap-1">
                              <UserCheck className="h-3 w-3" />
                              {remark.created_by_name || remark.created_by_email || "Unknown"}
                            </span>
                            <span className="flex items-center gap-1">
                              <ClockIcon className="h-3 w-3" />
                              {format(new Date(remark.created_at), "dd MMM yyyy, hh:mm a")}
                            </span>
                          </div>
                        </div>
                      ))}
                      {remarks.length === 0 && (
                        <p className="text-sm text-muted-foreground text-center py-4">
                          No updates yet. Add your first update below.
                        </p>
                      )}
                    </div>
                  )}

                  {/* Add Remark Form */}
                  <div className="space-y-2 mt-3">
                    <Textarea
                      value={newRemark}
                      onChange={(e) => setNewRemark(e.target.value)}
                      rows={2}
                      placeholder="Add your update/remark... (e.g., Sample sent, waiting for approval)"
                      className="text-sm"
                    />
                    <Button 
                      onClick={handleAddRemark} 
                      disabled={savingRemark || !newRemark.trim()}
                      className="w-full sm:w-auto"
                    >
                      {savingRemark ? (
                        <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                      ) : (
                        <Send className="h-4 w-4 mr-2" />
                      )}
                      Add Update
                    </Button>
                  </div>
                </>
              )}
            </div>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
