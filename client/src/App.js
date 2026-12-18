import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { useEffect, useState } from "react";
import { NavLink, Navigate, Route, Routes, useNavigate } from "react-router-dom";
import { api } from "./api";
import { NavIcon } from "./components/Icons.jsx";
import { UserAvatar } from "./components/UserAvatar.jsx";
import { AuthPage } from "./pages/AuthPage.jsx";
import { Overview } from "./pages/Overview.jsx";
import { OrganizationPage } from "./pages/OrganizationPage.jsx";
import { TaskBoard } from "./pages/TaskBoard.jsx";
import { DepartmentsPage } from "./pages/DepartmentsPage.jsx";
import { MembersPage } from "./pages/MembersPage.jsx";
import { ReportsPage } from "./pages/ReportsPage.jsx";
import { SettingsPage } from "./pages/SettingsPage.jsx";

export default function App() {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);

  async function refreshUser() {
    const response = await api.get("/auth/me");
    setUser(response.data.user);
    return response.data.user;
  }

  useEffect(() => {
    refreshUser().catch(() => setUser(null)).finally(() => setLoading(false));
  }, []);

  async function logout() {
    await api.post("/auth/logout");
    setUser(null);
  }

  if (loading) {
    return _jsxs("div", { className: "loading-screen", children: [_jsx("div", { className: "brand-mark", children: "CF" }), _jsx("p", { children: "Loading ClubFlow..." })] });
  }
  if (!user) {
    return _jsx(AuthPage, { onAuth: nextUser => refreshUser().catch(() => setUser(nextUser)) });
  }
  return _jsx(ApplicationShell, { user, onLogout: logout, onUserRefresh: refreshUser });
}

function ApplicationShell({ user, onLogout, onUserRefresh }) {
  const navigate = useNavigate();
  const [orgData, setOrgData] = useState(null);
  const [notifications, setNotifications] = useState([]);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [globalSearch, setGlobalSearch] = useState("");
  const canManageOrganization = !user.organization || user.position?.isAdmin;

  async function refreshOrg() {
    const response = await api.get("/organizations/mine");
    setOrgData(response.data);
  }

  async function refreshNotifications() {
    const response = await api.get("/notifications");
    setNotifications(response.data.notifications);
  }

  useEffect(() => {
    refreshOrg();
    refreshNotifications();
    const interval = setInterval(() => { refreshNotifications().catch(() => {}); }, 30000);
    const onFocus = () => { refreshNotifications().catch(() => {}); };
    window.addEventListener("focus", onFocus);
    return () => {
      clearInterval(interval);
      window.removeEventListener("focus", onFocus);
    };
  }, []);

  useEffect(() => {
    const toggleSidebar = () => {
      if (window.innerWidth > 900) document.body.classList.toggle("sidebar-collapsed");
    };
    const button = document.querySelector(".menu-button");
    button?.addEventListener("click", toggleSidebar);
    return () => button?.removeEventListener("click", toggleSidebar);
  }, []);

  async function logout() {
    await onLogout();
    navigate("/");
  }

  const navItems = [
    ["Overview", "/", "overview"],
    ...(canManageOrganization ? [["Organization", "/organization", "organization"]] : []),
    ["Task Board", "/tasks", "tasks"],
    ["My Tasks", "/my-tasks", "my-tasks"],
    ["Departments", "/departments", "departments"],
    ...(canManageOrganization ? [["Members", "/members", "members"]] : []),
    ["Reports", "/reports", "reports"],
    ["Settings", "/settings", "settings"]
  ];

  const currentPath = window.location.pathname;
  if (!canManageOrganization && ["/organization", "/members"].includes(currentPath)) {
    return _jsx(Navigate, { to: "/", replace: true });
  }

  return _jsxs("div", {
    className: "app-shell",
    children: [
      _jsxs("aside", {
        className: mobileOpen ? "sidebar open" : "sidebar",
        children: [
          _jsxs("div", { className: "sidebar-brand", children: [_jsx("div", { className: "brand-mark", children: "CF" }), _jsx("span", { children: "ClubFlow" })] }),
          _jsx("nav", {
            children: navItems.map(([label, path, icon]) => _jsxs(NavLink, {
              to: path,
              onClick: () => setMobileOpen(false),
              end: path === "/",
              children: [_jsx("span", { className: "nav-icon", children: _jsx(NavIcon, { name: icon }) }), _jsx("span", { className: "nav-label", children: label })]
            }, path))
          }),
          _jsxs("div", {
            className: "sidebar-user",
            children: [
              _jsx(UserAvatar, { user }),
              _jsxs("div", { children: [_jsx("strong", { children: user.fullName }), _jsx("small", { children: user.position?.name || "No position" })] })
            ]
          })
        ]
      }),
      mobileOpen && _jsx("div", { className: "sidebar-scrim", onClick: () => setMobileOpen(false) }),
      _jsxs("div", {
        className: "workspace",
        children: [
          _jsxs("header", {
            className: "topbar",
            children: [
              _jsx("button", { className: "icon-button menu-button", "aria-label": "Toggle navigation", onClick: () => setMobileOpen(true), children: _jsx(NavIcon, { name: "menu" }) }),
              _jsx("div", { className: "org-name", children: orgData?.organization?.name || "Create an organization" }),
              _jsxs("div", {
                className: "topbar-actions",
                children: [
                  _jsxs("form", {
                    className: "search",
                    onSubmit: event => {
                      event.preventDefault();
                      const q = globalSearch.trim();
                      navigate(q ? `/tasks?q=${encodeURIComponent(q)}` : "/tasks");
                    },
                    children: [
                      _jsx("span", { children: _jsx(NavIcon, { name: "search" }) }),
                      _jsx("input", {
                        value: globalSearch,
                        onChange: event => setGlobalSearch(event.target.value),
                        placeholder: "Search tasks...",
                        "aria-label": "Search tasks"
                      })
                    ]
                  }),
                  _jsxs("div", {
                    className: "notification-wrap",
                    children: [
                      _jsxs("button", {
                        className: "icon-button notification-button",
                        "aria-label": "Notifications",
                        onClick: () => {
                          const next = !notificationsOpen;
                          setNotificationsOpen(next);
                          if (next) refreshNotifications();
                        },
                        children: [
                          _jsx(NavIcon, { name: "bell" }),
                          (() => {
                            const unreadCount = notifications.filter(n => !n.read).length;
                            return unreadCount > 0 && _jsx("span", { className: "notification-badge", children: unreadCount > 9 ? "9+" : unreadCount });
                          })()
                        ]
                      }),
                      notificationsOpen && _jsxs("div", {
                        className: "notification-panel",
                        children: [
                          _jsxs("header", {
                            children: [
                              _jsx("strong", { children: "Notifications" }),
                              _jsx("button", {
                                onClick: async () => {
                                  await api.patch("/notifications/read-all");
                                  refreshNotifications();
                                },
                                children: "Mark all read"
                              })
                            ]
                          }),
                          notifications.length === 0
                            ? _jsx("p", { className: "muted", children: "No notifications yet." })
                            : notifications.map(n => _jsxs("div", {
                                className: n.read ? "notification-item-row" : "notification-item-row unread",
                                children: [
                                  _jsxs("button", {
                                    className: n.read ? "notification-item" : "notification-item unread",
                                    onClick: async () => {
                                      if (!n.read) await api.patch(`/notifications/${n._id}/read`);
                                      setNotificationsOpen(false);
                                      refreshNotifications();
                                      if (n.task) navigate(`/tasks?task=${n.task}`);
                                    },
                                    children: [_jsx("strong", { children: n.title }), _jsx("span", { children: n.message })]
                                  }),
                                  _jsx("button", {
                                    type: "button",
                                    className: "icon-button notification-delete",
                                    "aria-label": "Dismiss notification",
                                    onClick: async () => {
                                      await api.delete(`/notifications/${n._id}`);
                                      refreshNotifications();
                                    },
                                    children: "×"
                                  })
                                ]
                              }, n._id))
                        ]
                      })
                    ]
                  }),
                  _jsxs("button", {
                    className: "profile-button",
                    onClick: logout,
                    children: [_jsx(UserAvatar, { user, className: "avatar small" }), _jsx("span", { children: "Logout" })]
                  })
                ]
              })
            ]
          }),
          _jsx("main", {
            className: "main-content",
            children: _jsxs(Routes, {
              children: [
                _jsx(Route, { path: "/", element: _jsx(Overview, { orgData }) }),
                _jsx(Route, { path: "/organization", element: _jsx(OrganizationPage, { orgData, onRefresh: refreshOrg, onUserRefresh, user }) }),
                _jsx(Route, { path: "/tasks", element: _jsx(TaskBoard, { orgData, user }) }),
                _jsx(Route, { path: "/my-tasks", element: _jsx(TaskBoard, { orgData, user, onlyMine: true }) }),
                _jsx(Route, { path: "/departments", element: _jsx(DepartmentsPage, { orgData }) }),
                _jsx(Route, { path: "/members", element: _jsx(MembersPage, { orgData, onRefresh: refreshOrg }) }),
                _jsx(Route, { path: "/reports", element: _jsx(ReportsPage, {}) }),
                _jsx(Route, { path: "/settings", element: _jsx(SettingsPage, { user, onUserRefresh }) }),
                _jsx(Route, { path: "*", element: _jsx(Navigate, { to: "/", replace: true }) })
              ]
            })
          })
        ]
      })
    ]
  });
}
