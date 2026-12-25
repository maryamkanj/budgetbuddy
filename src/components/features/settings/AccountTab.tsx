'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { Eye, EyeOff, Key, LogOut, Shield, Trash2 } from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { DeleteAccountDialog } from '@/components/features/settings/DeleteAccountDialog';
import { useSupabaseAuth } from '@/providers/SupabaseAuthProvider';
import { newPasswordSchema, PASSWORD_MIN_LENGTH } from '@/lib/validation/auth';

export function AccountTab() {
  const { signOut, changePassword, deleteAccount } = useSupabaseAuth();
  const router = useRouter();
  const [updatingPassword, setUpdatingPassword] = useState(false);
  const [deletingAccount, setDeletingAccount] = useState(false);
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [isChangingPassword, setIsChangingPassword] = useState(false);
  const [showOldPassword, setShowOldPassword] = useState(false);
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [passwordForm, setPasswordForm] = useState({
    oldPassword: '',
    newPassword: '',
    confirmPassword: ''
  });

  const handlePasswordChange = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!passwordForm.oldPassword) {
      toast.error('Current password is required');
      return;
    }
    const newPassword = newPasswordSchema.safeParse(passwordForm.newPassword);
    if (!newPassword.success) {
      toast.error(newPassword.error.issues[0]?.message ?? 'Invalid new password');
      return;
    }
    if (passwordForm.newPassword !== passwordForm.confirmPassword) {
      toast.error('Passwords do not match');
      return;
    }

    setUpdatingPassword(true);
    const toastId = toast.loading('Verifying current password...');

    try {
      const result = await changePassword(passwordForm.oldPassword, passwordForm.newPassword);

      if (result && result.error) {
        toast.error(result.error, { id: toastId });
        setUpdatingPassword(false);
        return;
      }

      toast.success('Password updated successfully', { id: toastId });

      setTimeout(() => {
        setIsChangingPassword(false);
        setPasswordForm({ oldPassword: '', newPassword: '', confirmPassword: '' });
        setUpdatingPassword(false);
      }, 500);

    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'An unexpected error occurred';
      console.error('Password change error:', err);
      toast.error(message, { id: toastId });
      setUpdatingPassword(false);
    }
  };

  const handleDeleteAccountClick = () => {
    setShowDeleteModal(true);
  };

  const confirmDeleteAccount = async (password: string): Promise<string | null> => {
    setDeletingAccount(true);
    const { error } = await deleteAccount(password);
    if (error) {
      setDeletingAccount(false);
      return error;
    }
    toast.success('Account deleted successfully');
    router.push('/login');
    return null;
  };

  const handleLogout = async () => {
    await signOut();
    router.push('/login');
  };

  return (
    <>
                   <Card className="border-foreground/10 shadow-premium bg-card/50 backdrop-blur-md">
                     <CardHeader className="pb-4 sm:pb-6">
                       <CardTitle className="flex items-center gap-3 text-lg sm:text-xl font-brand">
                         <Shield className="h-5 w-5 text-brand-muted" />
                         Account Security
                       </CardTitle>
                     </CardHeader>
                     <CardContent className="space-y-10">
                       {!isChangingPassword ? (
                         <div className="space-y-4">
                           <p className="font-display font-bold text-foreground">Password Management</p>
                           <p className="text-xs sm:text-sm text-muted-foreground">
                             Keep your account secure by updating your password regularly.
                           </p>
                           <Button
                             variant="ghost"
                             onClick={() => setIsChangingPassword(true)}
                             className="w-full flex items-center justify-center gap-2 border border-foreground/10 hover:bg-foreground/5"
                           >
                             <Key className="h-4 w-4" />
                             Update Security Password
                           </Button>
                         </div>
                       ) : (
                         <form onSubmit={handlePasswordChange} className="space-y-6">
                           <div className="flex items-center justify-between border-b border-foreground/5 pb-3">
                             <p className="font-display font-bold text-foreground">Change Password</p>
                             <Button
                               type="button"
                               variant="ghost"
                               size="sm"
                               onClick={() => {
                                 setIsChangingPassword(false);
                                 setPasswordForm({ oldPassword: '', newPassword: '', confirmPassword: '' });
                               }}
                               className="text-xs h-8 px-3 text-brand-red hover:bg-brand-red/10"
                             >
                               Cancel
                             </Button>
                           </div>
                           <div className="space-y-4">
                             <div className="space-y-2">
                               <Label htmlFor="old-password">Current Password</Label>
                               <div className="relative">
                                 <Input
                                   id="old-password"
                                   type={showOldPassword ? "text" : "password"}
                                   placeholder="Current account password"
                                   value={passwordForm.oldPassword}
                                   onChange={(e) => setPasswordForm(prev => ({ ...prev, oldPassword: e.target.value }))}
                                   className="bg-foreground/5 border-foreground/10 pr-10 focus:border-brand-blue"
                                   required
                                 />
                                 <button
                                   type="button"
                                   aria-label={showOldPassword ? 'Hide current password' : 'Show current password'}
      aria-pressed={showOldPassword}
      onClick={() => setShowOldPassword(!showOldPassword)}
                                   className="absolute right-0 top-1/2 flex size-11 -translate-y-1/2 items-center justify-center rounded-md text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                                 >
                                   {showOldPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                                 </button>
                               </div>
                             </div>
                             <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                               <div className="space-y-2">
                                 <Label htmlFor="new-password">New Password</Label>
                                 <div className="relative">
                                   <Input
                                     id="new-password"
                                     type={showNewPassword ? "text" : "password"}
                                     placeholder={`Min ${PASSWORD_MIN_LENGTH} characters`}
                                     value={passwordForm.newPassword}
                                     onChange={(e) => setPasswordForm(prev => ({ ...prev, newPassword: e.target.value }))}
                                     className="bg-foreground/5 border-foreground/10 pr-10 focus:border-brand-blue"
                                     required
                                   />
                                   <button
                                     type="button"
                                     aria-label={showNewPassword ? 'Hide new password' : 'Show new password'}
      aria-pressed={showNewPassword}
      onClick={() => setShowNewPassword(!showNewPassword)}
                                     className="absolute right-0 top-1/2 flex size-11 -translate-y-1/2 items-center justify-center rounded-md text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                                   >
                                     {showNewPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                                   </button>
                                 </div>
                               </div>
                               <div className="space-y-2">
                                 <Label htmlFor="confirm-password">Confirm Password</Label>
                                 <div className="relative">
                                   <Input
                                     id="confirm-password"
                                     type={showConfirmPassword ? "text" : "password"}
                                     placeholder="Repeat new password"
                                     value={passwordForm.confirmPassword}
                                     onChange={(e) => setPasswordForm(prev => ({ ...prev, confirmPassword: e.target.value }))}
                                     className="bg-foreground/5 border-foreground/10 pr-10 focus:border-brand-blue"
                                     required
                                   />
                                   <button
                                     type="button"
                                     aria-label={showConfirmPassword ? 'Hide password confirmation' : 'Show password confirmation'}
      aria-pressed={showConfirmPassword}
      onClick={() => setShowConfirmPassword(!showConfirmPassword)}
                                     className="absolute right-0 top-1/2 flex size-11 -translate-y-1/2 items-center justify-center rounded-md text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                                   >
                                     {showConfirmPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                                   </button>
                                 </div>
                               </div>
                             </div>
                             <p className="text-xs text-muted-foreground">
                               Use upper and lower case letters, a number and a special character.
                             </p>
                             <Button type="submit" disabled={updatingPassword} className="w-full bg-brand-blue text-white">
                               <Key className="h-4 w-4 mr-2" />
                               {updatingPassword ? 'Updating...' : 'Save New Password'}
                             </Button>
                           </div>
                         </form>
                       )}

                       <div className="pt-6 border-t border-foreground/5">
                         <p className="font-display font-bold text-foreground mb-1.5">Danger Zone</p>
                         <p className="text-xs text-muted-foreground mb-5">Actions here are permanent and cannot be reversed.</p>
                         <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                           <Button onClick={handleLogout} variant="ghost" className="border border-foreground/10 hover:bg-foreground/5">
                             <LogOut className="h-4 w-4 mr-2" />
                             Log Out
                           </Button>
                           <Button
                             onClick={handleDeleteAccountClick}
                             variant="ghost"
                             disabled={deletingAccount}
                             className="text-brand-red border border-brand-red/20 hover:bg-brand-red/5"
                           >
                             <Trash2 className="h-4 w-4 mr-2" />
                             {deletingAccount ? 'Deleting...' : 'Delete Account'}
                           </Button>
                         </div>
                       </div>
                     </CardContent>
                   </Card>

      <DeleteAccountDialog
        isOpen={showDeleteModal}
        onClose={() => setShowDeleteModal(false)}
        onConfirm={confirmDeleteAccount}
        isLoading={deletingAccount}
      />
    </>
  );
}
