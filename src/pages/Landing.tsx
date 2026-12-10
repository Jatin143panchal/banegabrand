import { useState } from "react";
import { Link } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import {
  ArrowRight,
  BarChart3,
  Briefcase,
  Building2,
  CalendarCheck2,
  CheckCircle2,
  ChevronDown,
  ClipboardList,
  Clock,
  FolderKanban,
  Headphones,
  Layers,
  Lock,
  PhoneCall,
  ShieldCheck,
  Sparkles,
  Users,
  Zap,
} from "lucide-react";

const TRUST_STATS = [
  { value: "4", label: "Core Departments", sub: "Sales · IT · Creative · Operations" },
  { value: "100%", label: "Role-Based Access", sub: "Owner, Admin & Team Scoped" },
  { value: "< 2 min", label: "Instant Setup", sub: "Assign leads & projects fast" },
  { value: "24×7", label: "Live Sync", sub: "Real-time task & stage updates" },
];

const CORE_MODULES = [
  {
    icon: Users,
    tag: "Sales CRM",
    title: "Leads & Follow-up Queue",
    desc: "Capture leads, track due & overdue calls, and auto-surface daily priorities in Sales My Day.",
  },
  {
    icon: FolderKanban,
    tag: "Delivery",
    title: "Project Pipeline & Stages",
    desc: "Track every client brand from onboarding through design, development, packaging, and launch.",
  },
  {
    icon: CalendarCheck2,
    tag: "Execution",
    title: "My Day Task Sheet",
    desc: "Clean spreadsheet-style daily sheet with P0–P3 priorities, department tags, and 1-click completion.",
  },
  {
    icon: BarChart3,
    tag: "Leadership",
    title: "Admin Workload & Graphs",
    desc: "Interactive donut & team workload charts to spot overdue tasks and balance project managers.",
  },
  {
    icon: ShieldCheck,
    tag: "Security",
    title: "Strict RBAC & Permissions",
    desc: "Owner, Admin, and Employee hierarchy with department-scoped views and protected actions.",
  },
  {
    icon: Lock,
    tag: "Vault",
    title: "Client Links & Credentials",
    desc: "Store Drive folders, calendars, website URLs, Instagram credentials, and custom fields per project.",
  },
];

const HOW_IT_WORKS = [
  {
    step: "01",
    title: "Onboard Your Team & Departments",
    desc: "Add employees under Sales, IT, Creative, or Operations with clear role-based access in seconds.",
  },
  {
    step: "02",
    title: "Assign Leads, Projects & Tasks",
    desc: "Route incoming leads to Sales and assign project managers & deliverables with due dates.",
  },
  {
    step: "03",
    title: "Track Everything in Real Time",
    desc: "Team members clear their My Day sheet while Owners & Admins monitor live charts and delivery dates.",
  },
];

const DEPARTMENT_TABS = [
  {
    key: "sales",
    label: "Sales",
    headline: "Convert more leads without missing a single follow-up.",
    points: [
      "Newly assigned leads & overdue call reminders right in My Day",
      "One-tap phone calling, stage updates, and round-robin assignment",
      "Clean separation between Sales pipelines and Project delivery teams",
    ],
  },
  {
    key: "it",
    label: "IT & Dev",
    headline: "Ship websites, payment gateways, and QA on schedule.",
    points: [
      "Clear P0–P3 task sheet filtered directly to IT deliverables",
      "Instant checkbox completion with live project progress updates",
      "Direct links to staging URLs, Drive assets, and custom project fields",
    ],
  },
  {
    key: "creative",
    label: "Creative",
    headline: "Keep branding, packaging, and social calendars organized.",
    points: [
      "Centralized Drive links, content calendars, and social media credentials",
      "Track dielines, mockups, and brand identity stages in one place",
      "Know exactly who assigned each task and when it is due",
    ],
  },
  {
    key: "operations",
    label: "Operations",
    headline: "Oversee manufacturing, samples, and client launches effortlessly.",
    points: [
      "Prioritize active projects with upcoming delivery dates automatically",
      "Hide cancelled or refunded noise so teams focus on active deliveries",
      "Monitor project manager workload across every active brand",
    ],
  },
];

const PLANS = [
  {
    name: "Starter",
    price: "₹1,499",
    period: "/user/month",
    desc: "For small teams getting organized.",
    features: ["Up to 10 users", "Leads & My Day Sheet", "Project Stages Tracker", "Email Support"],
    cta: "Start Free Trial",
    highlight: false,
  },
  {
    name: "Growth",
    price: "₹2,999",
    period: "/user/month",
    desc: "Most popular for scaling agencies & brands.",
    features: [
      "Up to 50 users",
      "Full CRM + Project Suite",
      "Admin Analytics & Charts",
      "Multi-Department RBAC",
      "Priority Support",
    ],
    cta: "Start Free Trial",
    highlight: true,
  },
  {
    name: "Enterprise",
    price: "Custom",
    period: "",
    desc: "For multi-branch teams with custom workflows.",
    features: [
      "Unlimited users",
      "Dedicated Account Manager",
      "Custom Integrations & Email",
      "SLA & Onboarding Support",
    ],
    cta: "Contact Sales",
    highlight: false,
  },
];

const FAQS = [
  {
    q: "How quickly can our team start using BanegaBrand CRM?",
    a: "In under 2 minutes. Create employee accounts, pick their departments (Sales, IT, Creative, Operations), and they immediately see their scoped workspace.",
  },
  {
    q: "Can Sales and Project teams have separate views?",
    a: "Yes. Sales members see their Leads and Follow-up Queue in My Day, while IT, Creative, and Operations teams see their assigned project tasks and deliverables.",
  },
  {
    q: "How do Owners and Admins monitor progress?",
    a: "The Admin Dashboard provides interactive Task Health donut charts, Team Workload bar charts, and delivery-date-prioritized project lists.",
  },
  {
    q: "Are client links and social credentials stored securely?",
    a: "Yes. Each project includes a protected Documents & Links vault with Drive links, website URLs, Instagram credentials, and unlimited custom fields.",
  },
];

export default function Landing() {
  const [activeDept, setActiveDept] = useState<string>("sales");
  const [openFaq, setOpenFaq] = useState<number | null>(0);
  const currentDept = DEPARTMENT_TABS.find((d) => d.key === activeDept) || DEPARTMENT_TABS[0];

  return (
    <div className="min-h-screen bg-background text-foreground flex flex-col">
      {/* Top Trust Announcement Bar */}
      <div className="bg-primary text-primary-foreground text-xs py-2 px-4">
        <div className="container mx-auto flex flex-wrap items-center justify-between gap-2">
          <span className="flex items-center gap-1.5 font-medium">
            <Zap className="h-3.5 w-3.5" />
            All-in-One CRM &amp; Project Operations Platform for Modern Brand Teams
          </span>
          <div className="flex items-center gap-4 opacity-90">
            <span className="hidden sm:inline-flex items-center gap-1">
              <ShieldCheck className="h-3.5 w-3.5" /> Role-Based Security
            </span>
            <Link to="/auth" className="underline underline-offset-2 font-semibold">
              Sign in to Workspace →
            </Link>
          </div>
        </div>
      </div>

      {/* Sticky Header */}
      <header className="sticky top-0 z-50 backdrop-blur bg-background/90 border-b border-border">
        <div className="container mx-auto flex items-center justify-between h-16 px-4">
          <Link to="/landing" className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-lg bg-gradient-to-br from-primary to-accent flex items-center justify-center shadow-sm">
              <Sparkles className="w-5 h-5 text-primary-foreground" />
            </div>
            <div>
              <span className="font-bold text-lg tracking-tight block leading-none">BanegaBrand</span>
              <span className="text-[10px] text-muted-foreground tracking-wider uppercase">CRM &amp; Operations</span>
            </div>
          </Link>

          <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-muted-foreground">
            <a href="#modules" className="hover:text-foreground transition">Modules</a>
            <a href="#how-it-works" className="hover:text-foreground transition">How It Works</a>
            <a href="#departments" className="hover:text-foreground transition">Departments</a>
            <a href="#pricing" className="hover:text-foreground transition">Pricing</a>
            <a href="#faq" className="hover:text-foreground transition">FAQ</a>
          </nav>

          <div className="flex items-center gap-2">
            <Link to="/auth">
              <Button variant="ghost" size="sm">Login</Button>
            </Link>
            <Link to="/auth">
              <Button size="sm" className="gap-1.5">
                Get Started <ArrowRight className="h-3.5 w-3.5" />
              </Button>
            </Link>
          </div>
        </div>
      </header>

      {/* Split Hero Section */}
      <section className="relative overflow-hidden border-b bg-gradient-to-b from-primary/5 via-background to-background">
        <div className="container mx-auto px-4 py-14 md:py-20">
          <div className="grid lg:grid-cols-12 gap-10 items-center">
            <div className="lg:col-span-7 space-y-6">
              <Badge variant="secondary" className="px-3 py-1 text-xs font-medium">
                Built for BanegaBrand Teams · Sales, IT, Creative &amp; Operations
              </Badge>
              <h1 className="text-4xl md:text-5xl lg:text-6xl font-bold tracking-tight leading-[1.1]">
                Manage Leads, Projects &amp; Daily Tasks{" "}
                <span className="bg-gradient-to-r from-primary to-accent bg-clip-text text-transparent">
                  Without Chaos.
                </span>
              </h1>
              <p className="text-base md:text-lg text-muted-foreground max-w-2xl">
                One unified workspace where Sales closes follow-ups, Creative &amp; IT ship deliverables,
                and Leadership tracks real-time progress with zero spreadsheets.
              </p>

              <div className="flex flex-col sm:flex-row gap-3 pt-1">
                <Link to="/auth">
                  <Button size="lg" className="w-full sm:w-auto gap-2 shadow-md">
                    Launch Your Workspace <ArrowRight className="w-4 h-4" />
                  </Button>
                </Link>
                <a href="#modules">
                  <Button size="lg" variant="outline" className="w-full sm:w-auto">
                    Explore Modules
                  </Button>
                </a>
              </div>

              <div className="flex flex-wrap gap-x-6 gap-y-2 pt-2 text-xs md:text-sm text-muted-foreground">
                <span className="flex items-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600" /> Instant team onboarding
                </span>
                <span className="flex items-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600" /> Department-scoped My Day
                </span>
                <span className="flex items-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600" /> Live workload charts
                </span>
              </div>
            </div>

            {/* Right Action / Live Overview Card (Legal7-style quick-action card) */}
            <div className="lg:col-span-5">
              <Card className="border-primary/20 shadow-xl bg-card/95">
                <CardHeader className="pb-3 border-b bg-muted/30">
                  <div className="flex items-center justify-between">
                    <Badge variant="outline" className="bg-emerald-50 text-emerald-700 border-emerald-200 text-[11px]">
                      Live CRM Workflow
                    </Badge>
                    <span className="text-xs text-muted-foreground flex items-center gap-1">
                      <Clock className="h-3.5 w-3.5" /> Real-time Sync
                    </span>
                  </div>
                  <CardTitle className="text-xl pt-2">Start in 3 Simple Steps</CardTitle>
                  <CardDescription>
                    Everything your brand agency needs from first call to final launch.
                  </CardDescription>
                </CardHeader>
                <CardContent className="pt-5 space-y-4">
                  <div className="space-y-3">
                    {[
                      {
                        icon: PhoneCall,
                        title: "1. Capture & Follow Up Leads",
                        desc: "Auto-route leads to Sales with due/overdue call queues.",
                      },
                      {
                        icon: Layers,
                        title: "2. Launch Client Projects",
                        desc: "Track 25+ brand stages, delivery dates & custom links.",
                      },
                      {
                        icon: ClipboardList,
                        title: "3. Execute via My Day Sheet",
                        desc: "Prioritized P0–P3 task sheet with 1-click completion.",
                      },
                    ].map((item) => (
                      <div key={item.title} className="flex items-start gap-3 rounded-lg border p-3 bg-background">
                        <span className="h-8 w-8 rounded-md bg-primary/10 text-primary flex items-center justify-center shrink-0">
                          <item.icon className="h-4 w-4" />
                        </span>
                        <div>
                          <p className="text-sm font-semibold">{item.title}</p>
                          <p className="text-xs text-muted-foreground">{item.desc}</p>
                        </div>
                      </div>
                    ))}
                  </div>
                  <Link to="/auth" className="block pt-1">
                    <Button className="w-full gap-2" size="lg">
                      Sign In / Get Started <ArrowRight className="h-4 w-4" />
                    </Button>
                  </Link>
                </CardContent>
              </Card>
            </div>
          </div>
        </div>
      </section>

      {/* Trust Metrics Strip */}
      <section className="border-b bg-muted/20">
        <div className="container mx-auto px-4 py-8">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-6">
            {TRUST_STATS.map((stat) => (
              <div key={stat.label} className="text-center md:text-left">
                <div className="text-2xl md:text-3xl font-bold text-primary">{stat.value}</div>
                <div className="text-sm font-semibold mt-0.5">{stat.label}</div>
                <div className="text-xs text-muted-foreground">{stat.sub}</div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Core Modules Grid */}
      <section id="modules" className="container mx-auto px-4 py-16 md:py-20">
        <div className="text-center max-w-2xl mx-auto mb-12 space-y-2">
          <Badge variant="outline">Platform Modules</Badge>
          <h2 className="text-3xl md:text-4xl font-bold tracking-tight">
            Everything Your Business Needs in One Place
          </h2>
          <p className="text-muted-foreground text-sm md:text-base">
            Structured workflows built for fast-moving Indian brand &amp; agency teams.
          </p>
        </div>
        <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-5">
          {CORE_MODULES.map((m) => (
            <Card key={m.title} className="hover:shadow-md transition-all border-border/70">
              <CardHeader className="space-y-3">
                <div className="flex items-center justify-between">
                  <div className="w-10 h-10 rounded-lg bg-primary/10 text-primary flex items-center justify-center">
                    <m.icon className="w-5 h-5" />
                  </div>
                  <Badge variant="secondary" className="text-[11px]">{m.tag}</Badge>
                </div>
                <div>
                  <CardTitle className="text-base">{m.title}</CardTitle>
                  <CardDescription className="mt-1.5 text-sm leading-relaxed">{m.desc}</CardDescription>
                </div>
              </CardHeader>
            </Card>
          ))}
        </div>
      </section>

      {/* How It Works */}
      <section id="how-it-works" className="bg-muted/30 border-y py-16 md:py-20">
        <div className="container mx-auto px-4">
          <div className="text-center max-w-2xl mx-auto mb-12 space-y-2">
            <Badge variant="outline">Simple Workflow</Badge>
            <h2 className="text-3xl md:text-4xl font-bold tracking-tight">How BanegaBrand CRM Works</h2>
            <p className="text-muted-foreground text-sm md:text-base">
              Three clear steps from onboarding to daily execution.
            </p>
          </div>
          <div className="grid md:grid-cols-3 gap-6 max-w-5xl mx-auto">
            {HOW_IT_WORKS.map((item) => (
              <Card key={item.step} className="relative overflow-hidden">
                <CardHeader>
                  <span className="text-3xl font-extrabold text-primary/20">{item.step}</span>
                  <CardTitle className="text-lg pt-1">{item.title}</CardTitle>
                  <CardDescription className="text-sm leading-relaxed">{item.desc}</CardDescription>
                </CardHeader>
              </Card>
            ))}
          </div>
        </div>
      </section>

      {/* Department Solutions (Interactive Tabs) */}
      <section id="departments" className="container mx-auto px-4 py-16 md:py-20">
        <div className="text-center max-w-2xl mx-auto mb-10 space-y-2">
          <Badge variant="outline">Tailored By Department</Badge>
          <h2 className="text-3xl md:text-4xl font-bold tracking-tight">
            Built for Every Team in Your Company
          </h2>
        </div>

        <div className="max-w-4xl mx-auto">
          <div className="flex flex-wrap justify-center gap-2 mb-6">
            {DEPARTMENT_TABS.map((dept) => (
              <Button
                key={dept.key}
                type="button"
                variant={activeDept === dept.key ? "default" : "outline"}
                size="sm"
                className="rounded-full px-5"
                onClick={() => setActiveDept(dept.key)}
              >
                {dept.label}
              </Button>
            ))}
          </div>

          <Card className="border-primary/20 shadow-sm">
            <CardContent className="p-6 md:p-8 grid md:grid-cols-12 gap-6 items-center">
              <div className="md:col-span-7 space-y-4">
                <Badge variant="secondary">{currentDept.label} Workspace</Badge>
                <h3 className="text-2xl font-bold tracking-tight">{currentDept.headline}</h3>
                <ul className="space-y-2.5">
                  {currentDept.points.map((pt) => (
                    <li key={pt} className="flex items-start gap-2.5 text-sm text-muted-foreground">
                      <CheckCircle2 className="h-4 w-4 text-emerald-600 mt-0.5 shrink-0" />
                      <span>{pt}</span>
                    </li>
                  ))}
                </ul>
              </div>
              <div className="md:col-span-5 rounded-xl border bg-muted/30 p-5 space-y-3">
                <div className="flex items-center gap-2 text-sm font-semibold">
                  <Building2 className="h-4 w-4 text-primary" />
                  Ready for {currentDept.label}?
                </div>
                <p className="text-xs text-muted-foreground leading-relaxed">
                  Log in with your team account to see your scoped {currentDept.label} tasks, projects, and daily priorities.
                </p>
                <Link to="/auth" className="block">
                  <Button className="w-full gap-1.5" size="sm">
                    Open {currentDept.label} View <ArrowRight className="h-3.5 w-3.5" />
                  </Button>
                </Link>
              </div>
            </CardContent>
          </Card>
        </div>
      </section>

      {/* Pricing */}
      <section id="pricing" className="bg-muted/30 border-y py-16 md:py-20">
        <div className="container mx-auto px-4">
          <div className="text-center max-w-2xl mx-auto mb-12 space-y-2">
            <Badge variant="outline">Transparent Plans</Badge>
            <h2 className="text-3xl md:text-4xl font-bold tracking-tight">Simple, Flexible Pricing</h2>
            <p className="text-muted-foreground text-sm md:text-base">
              Choose the plan that fits your team size. Upgrade anytime.
            </p>
          </div>
          <div className="grid md:grid-cols-3 gap-6 max-w-5xl mx-auto">
            {PLANS.map((p) => (
              <Card key={p.name} className={`relative ${p.highlight ? "border-primary shadow-xl" : ""}`}>
                {p.highlight && (
                  <Badge className="absolute -top-3 left-1/2 -translate-x-1/2">Most Popular</Badge>
                )}
                <CardHeader>
                  <CardTitle>{p.name}</CardTitle>
                  <CardDescription>{p.desc}</CardDescription>
                  <div className="mt-4">
                    <span className="text-4xl font-bold">{p.price}</span>
                    <span className="text-muted-foreground text-sm">{p.period}</span>
                  </div>
                </CardHeader>
                <CardContent className="space-y-4">
                  <ul className="space-y-2">
                    {p.features.map((feat) => (
                      <li key={feat} className="flex items-start gap-2 text-sm">
                        <CheckCircle2 className="w-4 h-4 text-emerald-600 mt-0.5 shrink-0" />
                        <span>{feat}</span>
                      </li>
                    ))}
                  </ul>
                  <Link to="/auth" className="block">
                    <Button className="w-full" variant={p.highlight ? "default" : "outline"}>{p.cta}</Button>
                  </Link>
                </CardContent>
              </Card>
            ))}
          </div>
        </div>
      </section>

      {/* FAQ Section */}
      <section id="faq" className="container mx-auto px-4 py-16 md:py-20">
        <div className="text-center max-w-2xl mx-auto mb-10 space-y-2">
          <Badge variant="outline">Got Questions?</Badge>
          <h2 className="text-3xl md:text-4xl font-bold tracking-tight">Frequently Asked Questions</h2>
        </div>
        <div className="max-w-3xl mx-auto space-y-3">
          {FAQS.map((item, idx) => {
            const isOpen = openFaq === idx;
            return (
              <Card key={item.q} className="overflow-hidden">
                <button
                  type="button"
                  onClick={() => setOpenFaq(isOpen ? null : idx)}
                  aria-expanded={isOpen}
                  className="w-full flex items-center justify-between gap-4 p-4 text-left font-medium text-sm md:text-base hover:bg-muted/30 transition-colors"
                >
                  <span>{item.q}</span>
                  <ChevronDown className={`h-4 w-4 shrink-0 text-muted-foreground transition-transform ${isOpen ? "rotate-180" : ""}`} />
                </button>
                {isOpen && (
                  <div className="px-4 pb-4 text-sm text-muted-foreground leading-relaxed border-t pt-3">
                    {item.a}
                  </div>
                )}
              </Card>
            );
          })}
        </div>
      </section>

      {/* CTA Banner */}
      <section id="contact" className="container mx-auto px-4 pb-16">
        <Card className="bg-gradient-to-br from-primary to-accent border-0 text-primary-foreground">
          <CardContent className="p-8 md:p-14 flex flex-col md:flex-row items-center justify-between gap-6">
            <div className="space-y-2 text-center md:text-left">
              <h2 className="text-2xl md:text-3xl font-bold">Ready to streamline your brand operations?</h2>
              <p className="opacity-90 text-sm md:text-base max-w-xl">
                Join BanegaBrand teams managing Sales, IT, Creative, and Operations in one secure platform.
              </p>
            </div>
            <Link to="/auth" className="shrink-0">
              <Button size="lg" variant="secondary" className="gap-2">
                <Headphones className="w-4 h-4" />
                Enter Workspace <ArrowRight className="w-4 h-4" />
              </Button>
            </Link>
          </CardContent>
        </Card>
      </section>

      {/* Footer */}
      <footer className="mt-auto border-t border-border bg-muted/20 py-10">
        <div className="container mx-auto px-4 grid md:grid-cols-4 gap-8 text-sm">
          <div className="space-y-2 md:col-span-2">
            <div className="flex items-center gap-2 font-bold text-base">
              <Briefcase className="h-4 w-4 text-primary" />
              BanegaBrand Pvt Ltd
            </div>
            <p className="text-xs text-muted-foreground max-w-sm leading-relaxed">
              Unified CRM, project delivery tracker, and daily task management built for brand-building teams.
            </p>
          </div>
          <div className="space-y-2">
            <p className="font-semibold text-xs uppercase tracking-wider text-muted-foreground">Navigation</p>
            <ul className="space-y-1.5 text-xs text-muted-foreground">
              <li><a href="#modules" className="hover:text-foreground">Modules</a></li>
              <li><a href="#how-it-works" className="hover:text-foreground">How It Works</a></li>
              <li><a href="#departments" className="hover:text-foreground">Departments</a></li>
              <li><a href="#pricing" className="hover:text-foreground">Pricing</a></li>
            </ul>
          </div>
          <div className="space-y-2">
            <p className="font-semibold text-xs uppercase tracking-wider text-muted-foreground">Workspace</p>
            <ul className="space-y-1.5 text-xs text-muted-foreground">
              <li><Link to="/auth" className="hover:text-foreground">Team Login</Link></li>
              <li><a href="#faq" className="hover:text-foreground">FAQ</a></li>
              <li><span>team@banegabrand.com</span></li>
            </ul>
          </div>
        </div>
        <div className="container mx-auto px-4 mt-8 pt-6 border-t border-border text-xs text-muted-foreground flex flex-col sm:flex-row justify-between gap-2">
          <span>© {new Date().getFullYear()} BanegaBrand Pvt Ltd. All rights reserved.</span>
          <span>Secure · Role-Based · Real-time</span>
        </div>
      </footer>
    </div>
  );
}
