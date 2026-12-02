// services/automation.tsx
import { supabase } from "@/integrations/supabase/client";

export interface LeadConversionInput {
  id: string;
  name: string;
  company?: string | null;
  lead_type?: string | null;
  value?: number | null;
  assigned_to?: string | null;
  phone?: string | null;
  email?: string | null;
  address?: string | null;
}

export const automationService = {
  // Auto-create project when lead converts
  async handleLeadConversion(leadId: string, leadSnapshot?: LeadConversionInput) {
    const { data: existingProject } = await supabase
      .from("projects")
      .select("id,project_id,name")
      .eq("lead_id", leadId)
      .maybeSingle();

    if (existingProject) return existingProject;

    let lead: LeadConversionInput | null = leadSnapshot ?? null;
    if (!lead) {
      const { data } = await supabase
        .from("leads")
        .select("id,name,company,lead_type,value,assigned_to,phone,email,address")
        .eq("id", leadId)
        .maybeSingle();
      lead = data;
    }

    if (!lead) return null;

    const projectIdCode = `BB-${Date.now().toString().slice(-6)}`;
    const { data: project, error } = await supabase
      .from("projects")
      .insert({
        lead_id: leadId,
        project_id: projectIdCode,
        name: lead.company || lead.name,
        brand_name: lead.company || null,
        project_type: lead.lead_type || null,
        project_value: lead.value || null,
        project_manager: lead.assigned_to || null,
        client_phone: lead.phone || null,
        client_email: lead.email || null,
        client_address: lead.address || null,
      })
      .select()
      .single();

    if (error || !project) return null;

    await supabase.from("communications").insert({
      project_id: project.id,
      communication_type: "comment",
      message: `Project auto-created from lead: ${lead.name}`,
      user_id: lead.assigned_to,
    });

    if (lead.assigned_to) {
      await supabase.from("notifications").insert({
        user_id: lead.assigned_to,
        link: `/projects/${project.id}`,
        title: "New Project Created",
        message: `Project "${project.name}" has been auto-created from a converted lead.`,
        type: "info",
      });
    }

    return project;
  },

  // Auto-update completion percentage
  async updateProjectProgress(projectId: string) {
    const [{ data: tasks = [] }, { data: stages = [] }] = await Promise.all([
      supabase.from("project_tasks").select("status").eq("project_id", projectId),
      supabase.from("project_stages").select("status").eq("project_id", projectId),
    ]);

    const taskList = tasks ?? [];
    const stageList = stages ?? [];
    const taskProgress = taskList.length
      ? (taskList.filter((t) => t.status === "completed").length / taskList.length) * 100
      : 0;
    const stageProgress = stageList.length
      ? (stageList.filter((s) => s.status === "completed").length / stageList.length) * 100
      : 0;

    const overallProgress = taskProgress * 0.6 + stageProgress * 0.4;

    await supabase
      .from("projects")
      .update({ completion_percentage: Math.round(overallProgress) })
      .eq("id", projectId);
  },

  // Auto-update current stage
  async updateCurrentStage(projectId: string) {
    const { data: stages = [] } = await supabase
      .from("project_stages")
      .select("stage_name, status")
      .eq("project_id", projectId)
      .order("stage_order", { ascending: true });

    const currentStage = (stages ?? []).find((s) => s.status !== "completed");
    if (!currentStage) return;

    const stageMap: Record<string, string> = {
      "Product Discovery & Validation": "discovery",
      "Product Development & Sourcing": "development",
      "Brand Creation": "branding",
      "Launch Preparation": "launch_prep",
      "Product Launch": "launch",
      "Growth & Scale": "growth",
    };

    await supabase
      .from("projects")
      .update({ current_stage: stageMap[currentStage.stage_name] || "discovery" })
      .eq("id", projectId);
  },

  // Check for overdue tasks and create notifications
  async checkOverdueTasks() {
    const today = new Date().toISOString().split("T")[0];

    const { data: tasks } = await supabase
      .from("tasks")
      .select("*, projects(name)")
      .lt("due_date", today)
      .neq("status", "completed");

    if (!tasks) return;

    for (const task of tasks) {
      if (!task.assigned_to) continue;
      const message = `Task "${task.task_name}" in project "${task.projects?.name || ""}" is overdue.`;
      const { data: existing } = await supabase
        .from("notifications")
        .select("id")
        .eq("user_id", task.assigned_to)
        .eq("title", "Task Overdue")
        .eq("message", message)
        .maybeSingle();

      if (!existing) {
        await supabase.from("notifications").insert({
          user_id: task.assigned_to,
          link: `/projects/${task.project_id}`,
          title: "Task Overdue",
          message,
          type: "warning",
        });
      }
    }
  },

  // Check for upcoming launches
  async checkUpcomingLaunches() {
    const today = new Date();
    const nextWeek = new Date(today);
    nextWeek.setDate(nextWeek.getDate() + 7);

    const { data: projects } = await supabase
      .from("projects")
      .select("*")
      .eq("status", "active")
      .gte("expected_launch_date", today.toISOString().split("T")[0])
      .lte("expected_launch_date", nextWeek.toISOString().split("T")[0]);

    if (!projects) return;

    for (const project of projects) {
      if (project.project_manager && project.expected_launch_date) {
        await supabase.from("notifications").insert({
          user_id: project.project_manager,
          link: `/projects/${project.id}`,
          title: "Launch Date Approaching",
          message: `Project "${project.name}" launch date is approaching in ${Math.ceil(
            (new Date(project.expected_launch_date).getTime() - today.getTime()) / (1000 * 60 * 60 * 24)
          )} days.`,
          type: "warning",
        });
      }
    }
  },

  // Check for pending agreements
  async checkPendingAgreements() {
    const { data: agreements } = await supabase
      .from("agreements")
      .select("*, projects(name)")
      .in("status", ["not_sent", "draft", "sent"])
      .lt("created_at", new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString());

    if (!agreements) return;

    for (const agreement of agreements) {
      const { data: project } = await supabase
        .from("projects")
        .select("project_manager")
        .eq("id", agreement.project_id)
        .single();

      if (!project?.project_manager) continue;

      const message = `Agreement "${agreement.title}" for project "${agreement.projects?.name || ""}" is pending.`;
      const { data: existing } = await supabase
        .from("notifications")
        .select("id")
        .eq("user_id", project.project_manager)
        .eq("title", "Agreement Pending")
        .eq("message", message)
        .maybeSingle();

      if (!existing) {
        await supabase.from("notifications").insert({
          user_id: project.project_manager,
          link: `/projects/${agreement.project_id}`,
          title: "Agreement Pending",
          message,
          type: "warning",
        });
      }
    }
  },
};
