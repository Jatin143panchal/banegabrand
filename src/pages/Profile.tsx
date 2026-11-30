import { errorMessage } from "@/lib/errorMessage";
import { useMyProfile } from "@/hooks/useMyProfile";
import { useState, useRef } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { useUserRoles } from "@/hooks/useAdmin";
import { formatRoleLabel } from "@/lib/roles";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  CardDescription,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import {
  Avatar,
  AvatarFallback,
  AvatarImage,
} from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import {
  Camera,
  Eye,
  EyeOff,
  Save,
  KeyRound,
  Loader2,
  Trash2,
  User,
} from "lucide-react";
import { useToast } from "@/hooks/use-toast";

const MAX_FILE_SIZE_MB = 2;

export default function Profile() {
  const { user } = useAuth();
  const { data: roles } = useUserRoles();
  const { toast } = useToast();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const profile = useMyProfile();
  const [nameDraft, setDisplayName] = useState<string | null>(null);
  const displayName = nameDraft ?? profile.data?.display_name ?? "";
  const avatarUrl = profile.data?.avatar_url;
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [updatingPassword, setUpdatingPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [removing, setRemoving] = useState(false);
  const saveProfile = async () => {
    if (!user) return;
    if (!displayName.trim()) {
      toast({
        title: "Name required",
        description: "Please enter a display name",
        variant: "destructive",
      });
      return;
    }
    setLoading(true);
    const { error } = await supabase
      .from("profiles")
      .update({
        display_name: displayName.trim(),
      })
      .eq("user_id", user.id);
    setLoading(false);
    if (error) {
      toast({
        title: "Error",
        description: error.message,
        variant: "destructive",
      });
    } else {
      profile.update({ display_name: displayName.trim() });
      setDisplayName(null);
      toast({ title: "Profile updated successfully" });
    }
  };

  const onUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !user) return;

    // Reset input so same file can be selected again
    if (fileInputRef.current) fileInputRef.current.value = "";

    if (!file.type.startsWith("image/")) {
      toast({
        title: "Invalid file",
        description: "Please select an image file (JPG, PNG, WebP)",
        variant: "destructive",
      });
      return;
    }

    if (file.size > MAX_FILE_SIZE_MB * 1024 * 1024) {
      toast({
        title: "File too large",
        description: `Maximum size is ${MAX_FILE_SIZE_MB} MB`,
        variant: "destructive",
      });
      return;
    }

    setUploading(true);
    try {
      const ext = file.name.split(".").pop()?.toLowerCase() || "jpg";
      const path = `${user.id}/avatar-${Date.now()}.${ext}`;

      // Upload to storage
      const { error: uploadError } = await supabase.storage
        .from("avatars")
        .upload(path, file, {
          upsert: true,
          contentType: file.type,
        });

      if (uploadError) {
        toast({
          title: "Upload failed",
          description: uploadError.message,
          variant: "destructive",
        });
        return;
      }

      // Get public URL
      const { data: urlData } = supabase.storage
        .from("avatars")
        .getPublicUrl(path);

      const publicUrl = urlData.publicUrl;

      // Save to profile immediately
      const { error: updateError } = await supabase
        .from("profiles")
        .update({ avatar_url: publicUrl })
        .eq("user_id", user.id);

      if (updateError) {
        toast({
          title: "Photo uploaded but profile not updated",
          description: updateError.message,
          variant: "destructive",
        });
      } else {
        profile.update({ avatar_url: publicUrl });
        toast({ title: "Photo updated successfully" });
      }
    } catch (err: unknown) {
      toast({
        title: "Upload error",
        description: errorMessage(err, "Something went wrong"),
        variant: "destructive",
      });
    } finally {
      setUploading(false);
    }
  };

  const removePhoto = async () => {
    if (!user || !avatarUrl) return;
    setRemoving(true);
    try {
      const { error } = await supabase
        .from("profiles")
        .update({ avatar_url: null })
        .eq("user_id", user.id);

      if (error) {
        toast({
          title: "Error",
          description: error.message,
          variant: "destructive",
        });
      } else {
        profile.update({ avatar_url: null });
        // Try to delete from storage (best-effort)
        const match = avatarUrl.match(/\/avatars\/(.+)$/);
        if (match?.[1]) {
          await supabase.storage.from("avatars").remove([decodeURIComponent(match[1])]);
        }
        toast({ title: "Photo removed" });
      }
    } catch (err: unknown) {
      toast({
        title: "Error",
        description: errorMessage(err, "Could not remove photo"),
        variant: "destructive",
      });
    } finally {
      setRemoving(false);
    }
  };

  const passwordTooShort = !!newPassword && newPassword.length < 6;
  const passwordsMismatch = !!confirmPassword && newPassword !== confirmPassword;

  const updatePassword = async () => {
    if (updatingPassword) return;
    if (!newPassword || newPassword.length < 6) {
      toast({
        title: "Password too short",
        description: "Minimum 6 characters required",
        variant: "destructive",
      });
      return;
    }
    if (newPassword !== confirmPassword) {
      toast({
        title: "Passwords do not match",
        description: "Please re-enter the same password",
        variant: "destructive",
      });
      return;
    }

    setUpdatingPassword(true);
    try {
      const { error } = await supabase.auth.updateUser({ password: newPassword });
      if (error) {
        toast({
          title: "Error",
          description: error.message,
          variant: "destructive",
        });
      } else {
        toast({ title: "Password updated successfully" });
        setNewPassword("");
        setConfirmPassword("");
        setShowNewPassword(false);
        setShowConfirmPassword(false);
      }
    } finally {
      setUpdatingPassword(false);
    }
  };

  const initials = (displayName || user?.email || "U")
    .slice(0, 2)
    .toUpperCase();

  if (profile.isLoading) {
    return (
      <div className="flex items-center justify-center h-64">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    );
  }

  if (profile.isError && !profile.data) {
    return (
      <div role="alert" className="p-6 text-sm text-destructive flex items-center gap-3">
        <span>{profile.error.message}</span>
        <Button variant="outline" size="sm" onClick={() => void profile.refetch()}>Retry</Button>
      </div>
    );
  }

  return (
    <div className="max-w-3xl mx-auto space-y-6 p-4 md:p-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">My Profile</h1>
        <p className="text-muted-foreground text-sm">
          Manage your name, photo and password
        </p>
      </div>

      {/* Profile card */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <User className="h-5 w-5" />
            Profile Details
          </CardTitle>
          <CardDescription>Update your display name and photo</CardDescription>
        </CardHeader>
        <CardContent className="space-y-6">
          <div className="flex flex-col sm:flex-row items-start sm:items-center gap-6">
            <div className="relative group">
              <Avatar className="h-24 w-24 border-2 border-muted">
                {avatarUrl ? (
                  <AvatarImage src={avatarUrl} alt={displayName || "Avatar"} />
                ) : null}
                <AvatarFallback className="bg-primary text-primary-foreground text-xl">
                  {initials}
                </AvatarFallback>
              </Avatar>

              {/* Camera overlay */}
              <label
                className={`absolute bottom-0 right-0 bg-primary text-primary-foreground p-2 rounded-full cursor-pointer hover:opacity-90 shadow-md transition-opacity ${
                  uploading ? "opacity-50 pointer-events-none" : ""
                }`}
                title="Change photo"
              >
                {uploading ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Camera className="h-4 w-4" />
                )}
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/jpeg,image/png,image/webp,image/gif"
                  className="hidden"
                  onChange={onUpload}
                  disabled={uploading}
                />
              </label>
            </div>

            <div className="flex-1 space-y-2">
              <div className="text-sm text-muted-foreground">{user?.email}</div>
              <div className="flex flex-wrap gap-2">
                {roles?.map((r) => (
                  <Badge key={r} variant="secondary">
                    {formatRoleLabel(r)}
                  </Badge>
                ))}
              </div>
              <p className="text-xs text-muted-foreground">
                JPG, PNG or WebP · Max {MAX_FILE_SIZE_MB} MB
              </p>
              {avatarUrl && (
                <Button
                  variant="ghost"
                  size="sm"
                  className="text-destructive h-8 px-2"
                  onClick={removePhoto}
                  disabled={removing || uploading}
                >
                  {removing ? (
                    <Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" />
                  ) : (
                    <Trash2 className="h-3.5 w-3.5 mr-1.5" />
                  )}
                  Remove photo
                </Button>
              )}
            </div>
          </div>

          <div className="grid gap-2 max-w-md">
            <Label htmlFor="displayName">Display Name</Label>
            <Input
              id="displayName"
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              placeholder="Your name"
            />
          </div>

          <Button onClick={saveProfile} disabled={loading || uploading}>
            {loading ? (
              <Loader2 className="h-4 w-4 mr-2 animate-spin" />
            ) : (
              <Save className="h-4 w-4 mr-2" />
            )}
            Save Profile
          </Button>
        </CardContent>
      </Card>

      {/* Password card */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <KeyRound className="h-5 w-5" />
            Change Password
          </CardTitle>
          <CardDescription>
            Choose a strong password with at least 6 characters
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4 max-w-md">
          <div className="grid gap-2">
            <Label htmlFor="newPassword">New Password</Label>
            <div className="relative">
              <Input
                id="newPassword"
                type={showNewPassword ? "text" : "password"}
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                minLength={6}
                placeholder="Enter new password"
                autoComplete="new-password"
                className="pr-11"
              />
              <button
                type="button"
                aria-label={showNewPassword ? "Hide new password" : "Show new password"}
                onClick={() => setShowNewPassword(v => !v)}
                className="absolute inset-y-0 right-0 flex w-11 items-center justify-center text-muted-foreground"
              >
                {showNewPassword ? <EyeOff size={17} /> : <Eye size={17} />}
              </button>
            </div>
            {passwordTooShort && (
              <p role="alert" className="text-xs text-destructive">Password must be at least 6 characters.</p>
            )}
          </div>
          <div className="grid gap-2">
            <Label htmlFor="confirmPassword">Confirm Password</Label>
            <div className="relative">
              <Input
                id="confirmPassword"
                type={showConfirmPassword ? "text" : "password"}
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                minLength={6}
                placeholder="Re-enter new password"
                autoComplete="new-password"
                className="pr-11"
              />
              <button
                type="button"
                aria-label={showConfirmPassword ? "Hide confirm password" : "Show confirm password"}
                onClick={() => setShowConfirmPassword(v => !v)}
                className="absolute inset-y-0 right-0 flex w-11 items-center justify-center text-muted-foreground"
              >
                {showConfirmPassword ? <EyeOff size={17} /> : <Eye size={17} />}
              </button>
            </div>
            {passwordsMismatch && (
              <p role="alert" className="text-xs text-destructive">Passwords do not match.</p>
            )}
          </div>
          <Button
            onClick={updatePassword}
            variant="outline"
            disabled={updatingPassword || !newPassword || passwordTooShort || passwordsMismatch}
          >
            {updatingPassword ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <KeyRound className="h-4 w-4 mr-2" />}
            {updatingPassword ? "Updating..." : "Update Password"}
          </Button>
        </CardContent>
      </Card>
    </div>
  );
}
