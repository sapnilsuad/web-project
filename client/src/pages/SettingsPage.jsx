import { useState } from "react";
import { api } from "../api";
import { errorMessage } from "../utils/taskHelpers.js";

export function SettingsPage({ user, onUserRefresh }) {
  const [fullName, setFullName] = useState(user.fullName || "");
  const [profilePicture, setProfilePicture] = useState(user.profilePicture || "");
  const [message, setMessage] = useState("");
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [passwordMessage, setPasswordMessage] = useState("");

  async function save(event) {
    event.preventDefault();
    try {
      await api.patch("/auth/profile", { fullName, profilePicture });
      await onUserRefresh?.();
      setMessage("Profile updated");
    } catch (error) {
      setMessage(errorMessage(error));
    }
  }

  async function changePassword(event) {
    event.preventDefault();
    setPasswordMessage("");
    try {
      await api.patch("/auth/password", { currentPassword, newPassword });
      setCurrentPassword("");
      setNewPassword("");
      setPasswordMessage("Password updated");
    } catch (error) {
      setPasswordMessage(errorMessage(error));
    }
  }

  return (
    <div>
      <div className="page-heading">
        <div>
          <p className="eyebrow">ACCOUNT</p>
          <h1>Settings</h1>
        </div>
      </div>
      <section className="organization-grid">
        <form className="form-panel" onSubmit={save}>
          <h2>Profile</h2>
          <label>
            Full name
            <input value={fullName} onChange={e => setFullName(e.target.value)} required />
          </label>
          <label>
            Profile picture URL
            <input value={profilePicture} onChange={e => setProfilePicture(e.target.value)} />
          </label>
          <label>
            Email
            <input value={user.email || ""} disabled />
          </label>
          {message && <div className="notice">{message}</div>}
          <button className="primary-button">Save changes</button>
        </form>
        <form className="form-panel" onSubmit={changePassword}>
          <h2>Change password</h2>
          <label>
            Current password
            <input type="password" value={currentPassword} onChange={e => setCurrentPassword(e.target.value)} required />
          </label>
          <label>
            New password
            <input type="password" value={newPassword} onChange={e => setNewPassword(e.target.value)} required minLength={8} />
          </label>
          {passwordMessage && <div className="notice">{passwordMessage}</div>}
          <button className="secondary-button">Update password</button>
        </form>
      </section>
    </div>
  );
}
