import { useState, type FormEvent } from "react";
import { ArrowRight, Eye, EyeOff } from "lucide-react";
import { Link, useNavigate } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";

type Mode = "login" | "signup" | "forgot" | "reset";
const titles = { login: "Welcome back", signup: "Create your account", forgot: "Forgot password?", reset: "Set a new password" };
const actions = { login: "Sign in", signup: "Create account", forgot: "Send reset link", reset: "Save password" };

export default function Auth({ recovery = false }: { recovery?: boolean }) {
  const { user, loading } = useAuth();
  const navigate = useNavigate();
  const [mode, setMode] = useState<Mode>(recovery ? "reset" : "login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [fullName, setFullName] = useState("");
  const [visible, setVisible] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const expired = mode === "reset" && !loading && !user;

  function switchMode(next: Mode) {
    setMode(next);
    setError("");
    setNotice("");
    setVisible(false);
    setPassword("");
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const credentials = { email: email.trim(), password };
      if (mode === "login") {
        const { error } = await supabase.auth.signInWithPassword(credentials);
        if (error) throw error;
      } else if (mode === "signup") {
        const { data, error } = await supabase.auth.signUp({
          ...credentials, options: { data: { full_name: fullName.trim() }, emailRedirectTo: window.location.origin },
        });
        if (error) throw error;
        if (!data.session) {
          switchMode("login");
          setNotice("Check your email to confirm your account, then sign in.");
        }
      } else if (mode === "forgot") {
        const { error } = await supabase.auth.resetPasswordForEmail(credentials.email, {
          redirectTo: window.location.origin + "/reset-password",
        });
        if (error) throw error;
        setNotice("If your email is registered, a password reset link is on its way.");
      } else {
        const { error } = await supabase.auth.updateUser({ password });
        if (error) throw error;
        navigate("/", { replace: true });
      }
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Unable to complete your request. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  const textButton = "font-semibold text-primary underline-offset-4 hover:underline focus-visible:underline disabled:opacity-50";
  return (
    <main className="flex min-h-dvh items-center justify-center bg-[#252929] px-3 py-5 sm:p-8 lg:p-12">
      <div className="grid w-full max-w-[1180px] overflow-hidden rounded-2xl bg-white text-slate-900 shadow-2xl md:grid-cols-[minmax(320px,0.95fr)_1.6fr] lg:grid-cols-[0.92fr_1.8fr]">
        <section className="flex min-h-[540px] flex-col justify-between gap-10 px-7 py-8 sm:px-10 md:min-h-[620px] lg:px-11 lg:py-10">
          <Link to="/" className="w-fit" aria-label="BanegaBrand home">
            <img src="/banega-brand-logo-opt.png" alt="BanegaBrand" width="360" height="117" className="h-11 w-auto" />
          </Link>
          <div>
            <h1 className="text-3xl font-bold tracking-tight">{titles[mode]}</h1>
            <p className="mt-2 text-sm leading-6 text-slate-600">
              {mode === "login" && <>New to BanegaBrand? <button className={textButton} disabled={busy} onClick={() => switchMode("signup")}>Create an account</button></>}
              {mode === "signup" && <>Already have an account? <button className={textButton} disabled={busy} onClick={() => switchMode("login")}>Sign in</button></>}
              {mode === "forgot" && "Enter your work email to receive a reset link."}
              {mode === "reset" && (expired ? "This link is invalid or has expired." : "Choose a new password for your CRM account.")}
            </p>
            {expired ? <button className={textButton + " mt-4"} onClick={() => switchMode("forgot")}>Request another link</button> :
              <form onSubmit={submit} className="mt-7 space-y-5">
                {mode === "signup" && <div className="grid gap-2"><Label htmlFor="full-name">Full name</Label><Input id="full-name" autoComplete="name" value={fullName} onChange={e => setFullName(e.target.value)} required /></div>}
                {mode !== "reset" && <div className="grid gap-2"><Label htmlFor="email">Email address</Label><Input id="email" type="email" autoComplete="email" placeholder="you@company.com" value={email} onChange={e => setEmail(e.target.value)} required /></div>}
                {mode !== "forgot" && <div className="grid gap-2">
                  <div className="flex items-baseline justify-between gap-2">
                    <Label htmlFor="password">{mode === "reset" ? "New password" : "Password"}</Label>
                    {mode === "login" && <button type="button" className={textButton + " text-xs"} disabled={busy} onClick={() => switchMode("forgot")}>Forgot password?</button>}
                  </div>
                  <div className="relative">
                    <Input id="password" type={visible ? "text" : "password"} autoComplete={mode === "login" ? "current-password" : "new-password"} placeholder="Enter your password" minLength={mode === "login" ? undefined : 6} value={password} onChange={e => setPassword(e.target.value)} required className="pr-11" />
                    <button type="button" aria-label={visible ? "Hide password" : "Show password"} onClick={() => setVisible(!visible)} className="absolute inset-y-0 right-0 flex w-11 items-center justify-center text-slate-500">{visible ? <EyeOff size={17} /> : <Eye size={17} />}</button>
                  </div>
                </div>}
                {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
                {notice && <p role="status" className="text-sm text-teal-800">{notice}</p>}
                <Button type="submit" disabled={busy || loading} className="h-11 w-full rounded-full font-semibold">{busy ? "Please wait..." : actions[mode]} <ArrowRight aria-hidden size={16} /></Button>
                {mode === "forgot" && <Link to="/auth" className={textButton + " block text-center text-sm"} onClick={() => switchMode("login")}>Back to sign in</Link>}
              </form>}
          </div>
          <p className="text-xs text-slate-500">BanegaBrand Sales CRM</p>
        </section>
        <aside className="relative hidden overflow-hidden bg-[#173c39] md:block">
          <div className="absolute inset-0 bg-[url('/login-workspace.jpg')] bg-cover bg-center" />
          <div className="absolute inset-0 bg-gradient-to-b from-black/60 via-transparent to-transparent" />
          <div className="relative max-w-sm p-9 text-white lg:p-12">
            <h2 className="text-3xl font-semibold leading-tight tracking-tight">Your sales workspace</h2>
            <p className="mt-3 text-sm leading-6 text-white/95">Track leads, plan follow-ups and manage your tasks in one place.</p>
          </div>
        </aside>
      </div>
    </main>
  );
}
