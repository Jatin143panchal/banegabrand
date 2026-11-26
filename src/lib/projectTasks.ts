export interface Project {
  id: string;
  project_id: string;
  lead_id: string | null;
  name: string;
  brand_name: string | null;
  project_type: string | null;
  project_value: number | null;
  start_date: string | null;
  expected_launch_date: string | null;
  project_manager: string | null;
  current_stage: string;
  completion_percentage: number;
  status: string;
  priority: string;
  client_address: string | null;
  client_phone: string | null;
  client_email: string | null;
  image_url: string | null;
  product_category: string | null;
  products_to_launch: number | null;
  /** Free-text note e.g. fragrance of perfume, or custom text when category is Other */
  product_category_note: string | null;
  created_at: string;
  updated_at: string;
}

export interface ProjectTask {
  id: string;
  project_id: string;
  stage_id: string | null;
  department_id: string | null;
  task_name: string;
  description: string | null;
  department: string | null;
  assigned_to: string | null;
  assigned_to_email: string | null;
  assigned_to_name: string | null;
  assigned_by: string | null;
  priority: string;
  status: string;
  start_date: string | null;
  due_date: string | null;
  completion_date: string | null;
  employee_remarks: string | null;
  created_at?: string | null;
  assigned_at?: string | null;
  updated_at?: string | null;
}

export interface ProjectNote {
  id: string;
  project_id: string;
  note_type: string;
  title: string | null;
  content: string;
  created_by: string | null;
  created_by_email: string | null;
  created_at: string;
  updated_at: string;
}

export interface MyTaskRow extends ProjectTask {
  projects: {
    name: string;
    project_id: string;
    brand_name: string | null;
    client_phone: string | null;
    client_email: string | null;
    client_address: string | null;
    current_stage: string | null;
    status: string | null;
  } | null;
}

export interface TaskSubtask {
  id: string;
  task_id: string;
  title: string;
  tag: string | null;
  status: string;
  assigned_to_email: string | null;
  assigned_to_name: string | null;
  note: string | null;
  created_at: string;
  updated_at?: string | null;
}

export interface TaskRemark {
  id: string;
  task_id: string;
  remark: string;
  created_by_email: string | null;
  created_by_name: string | null;
  created_at: string;
}

export interface ITTeamMember {
  id: string;
  name: string;
  email: string;
  role: string | null;
  active: boolean;
}

export function getPriorityColor(priority: string) {
  const colors: Record<string, string> = {
    urgent: "text-red-600 bg-red-100 border-red-200",
    high: "text-orange-600 bg-orange-100 border-orange-200",
    medium: "text-blue-600 bg-blue-100 border-blue-200",
    low: "text-gray-600 bg-gray-100 border-gray-200"
  };
  return colors[priority] || colors.medium;
}
