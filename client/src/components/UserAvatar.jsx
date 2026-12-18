import { useState } from "react";

export function UserAvatar({ user, className = "avatar" }) {
  const [imgFailed, setImgFailed] = useState(false);
  const initial = user?.fullName?.slice(0, 1).toUpperCase() || "U";
  if (user?.profilePicture && !imgFailed) {
    return (
      <span className={className}>
        <img
          src={user.profilePicture}
          alt={user.fullName || "User"}
          onError={() => setImgFailed(true)}
        />
      </span>
    );
  }
  return <span className={className}>{initial}</span>;
}
