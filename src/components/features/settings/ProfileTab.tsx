'use client';

import { useState } from 'react';
import { toast } from 'sonner';
import { Edit, Save, User as UserIcon } from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { TierBadge } from '@/components/features/saas/BadgeTier';
import { useSupabaseAuth } from '@/providers/SupabaseAuthProvider';
import { useSubscription } from '@/providers/SubscriptionProvider';
import { Database } from '@/types/database';

export function ProfileTab({ userProfile }: { userProfile: Database['public']['Tables']['users']['Row'] }) {
  const { updateProfile } = useSupabaseAuth();
  const { tier: subscriptionTier } = useSubscription();
  const [isEditingProfile, setIsEditingProfile] = useState(false);
  const [updatingProfile, setUpdatingProfile] = useState(false);
  const [name, setName] = useState(userProfile.name || '');

  const handleProfileUpdate = async (e: React.FormEvent) => {
    e.preventDefault();
    setUpdatingProfile(true);

    const toastId = toast.loading('Updating profile...');
    const { error } = await updateProfile({ name });
    if (error) {
      toast.error(error, { id: toastId });
    } else {
      toast.success('Profile updated successfully', { id: toastId });
      setIsEditingProfile(false);
    }
    setUpdatingProfile(false);
  };

  return (
    <Card className="border-foreground/10 shadow-premium bg-card/50 backdrop-blur-md">
      <CardHeader className="pb-4 sm:pb-6">
        <CardTitle className="flex items-center gap-3 text-lg sm:text-xl font-brand">
          <UserIcon className="h-5 w-5 text-brand-blue" />
          Profile Information
        </CardTitle>
      </CardHeader>
      <CardContent>
        <form onSubmit={handleProfileUpdate} className="space-y-4">
          <div className="space-y-2">
            <div className="flex justify-between items-center mb-1">
              <Label htmlFor="name">Name</Label>
              {!isEditingProfile && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    setName(userProfile.name || '');
                    setIsEditingProfile(true);
                  }}
                  className="h-7 text-xs text-primary-text hover:bg-primary/5"
                >
                  <Edit className="h-3 w-3 mr-1" />
                  Edit Profile
                </Button>
              )}
            </div>
            <Input
              id="name"
              value={isEditingProfile ? name : userProfile.name || ''}
              onChange={(e) => setName(e.target.value)}
              readOnly={!isEditingProfile}
              className={`transition-all duration-200 ${!isEditingProfile ? 'bg-secondary/30 border-transparent cursor-default' : 'border-border'}`}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="email">Email</Label>
            <Input
              id="email"
              type="email"
              value={userProfile.email || ''}
              readOnly
              className="border-border opacity-70 bg-secondary"
            />
          </div>
          <div className="flex items-center gap-3 p-3 rounded-xl bg-foreground/5 border border-foreground/5">
            <TierBadge tier={subscriptionTier} />
            <span className="text-xs sm:text-sm text-muted-foreground">Current subscription plan</span>
          </div>
          {isEditingProfile && (
            <div className="flex flex-col sm:flex-row gap-3 pt-2">
              <Button
                type="submit"
                disabled={updatingProfile}
                className="bg-gradient-to-r from-brand-blue to-brand-accent text-white hover:brightness-110 shadow-lg shadow-brand-blue/20"
              >
                <Save className="h-4 w-4 mr-2" />
                {updatingProfile ? 'Saving...' : 'Save Changes'}
              </Button>
              <Button
                type="button"
                variant="ghost"
                onClick={() => setIsEditingProfile(false)}
                className="border border-foreground/10 hover:bg-foreground/5"
              >
                Cancel
              </Button>
            </div>
          )}
        </form>
      </CardContent>
    </Card>
  );
}
