import { useState } from 'react';
import { Download, LogOut, Pencil } from 'lucide-react';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import { Avatar } from '../../components/Avatar';
import { FieldInput } from '../../components/common';
import { ProfileForm } from '../../components/ProfileForm';
import { Sheet } from '../../components/ui/sheet';
import { useInstall } from '../../pwa/install';
import { useAuth } from '../../store/auth';
import { usePreferences } from '../../store/preferences';
import { useToasts } from '../../store/toasts';
import { errorMessage, plural } from '../../utils/format';
import { AllowNotifications } from './NewJob';
import { useField } from './store';
export function Account() {
  const { user, logout } = useAuth();
  const { theme, set } = usePreferences();
  const waiting = useField((s) => s.queue.length);
  const online = useField((s) => s.state !== 'offline');
  const prompt = useInstall((s) => s.prompt);
  const toast = useToasts((s) => s.add);
  const [asking, setAsking] = useState(false);
  const [editing, setEditing] = useState(false);
  const leave = async () => {
    try {
      await logout();
    } catch (error) {
      toast(errorMessage(error), 'error');
    }
  };
  return (
    <>
      <h1>Account</h1>
      <div className="profile-picture">
        <Avatar user={user} large />
        <div>
          <strong>{user.name}</strong>
          <p>{user.email}</p>
          {user.bio && <p>{user.bio}</p>}
        </div>
      </div>
      <button
        type="button"
        className="op-button light"
        disabled={!online}
        onClick={() => setEditing(true)}
      >
        <Pencil size={20} />
        Edit profile
      </button>
      {prompt && (
        <button
          type="button"
          className="op-button light"
          onClick={() => {
            prompt.prompt();
            useInstall.setState({ prompt: null });
          }}
        >
          <Download size={20} />
          Install on this phone
        </button>
      )}
      <AllowNotifications explain />
      <div className="op-form">
        <FieldInput label="Appearance">
          <select
            value={theme}
            onChange={(e) => set({ theme: e.target.value })}
          >
            <option value="system">Same as this phone</option>
            <option value="light">Light</option>
            <option value="dark">Dark</option>
          </select>
        </FieldInput>
      </div>
      <button
        type="button"
        className="op-button danger"
        disabled={!online}
        onClick={() => (waiting ? setAsking(true) : leave())}
      >
        <LogOut size={20} />
        Sign out
      </button>
      {!online && (
        <p className="op-hint">
          Editing your profile and signing out need a connection.
        </p>
      )}
      {editing && (
        <Sheet title="Your profile" onClose={() => setEditing(false)}>
          <ProfileForm />
        </Sheet>
      )}
      {asking && (
        <ConfirmDialog
          title="Sign out with unsent work?"
          description={`${plural(waiting, 'entry has', 'entries have')} not reached the office. They stay on this device and are sent only after you sign in here again.`}
          destructive
          confirm="Sign out"
          onConfirm={leave}
          onClose={() => setAsking(false)}
        />
      )}
    </>
  );
}
