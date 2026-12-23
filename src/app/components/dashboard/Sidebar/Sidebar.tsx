"use client";

import React, { useCallback, useEffect, useId, useRef, useState } from "react";
import Image from "next/image";
import { usePathname, useSearchParams } from "next/navigation";
import { FiX, FiChevronDown, FiChevronRight } from "react-icons/fi";
import { useTheme } from "@/app/providers/ThemeProvider";
import { conciergeGroupsForMode, getConciergeActiveLabel, parseConciergeGroups } from "./conciergeNavigation";
import { displayModes, displayModeOptions, normalizeDisplayMode } from "@/features/shared/displayModes";
import { useLocalPreference } from "@/features/shared/useLocalPreference";
import { useConciergePreferences } from "@/app/dashboard/concierge/useConciergePreferences";
import { conciergeKey } from "@/app/dashboard/concierge/conciergePreferences";
import { moveNavigationFavorite, parseNavigationFavoriteIds, toggleNavigationFavorite } from "@/features/shared/navigationFavorites";
import { CONCIERGE_PROFILE_TAB_IDS } from "@/app/components/dashboard/concierge/conciergeTabsConfig";
import { ConciergeSidebarLink } from "./ConciergeSidebarLink";
import { ConciergeOrnament, ConciergeMuchaIllustration } from "./ConciergeOrnaments";
import { getOwnerActivePath } from "./ownerNavigation";
import { useUserType } from "@/app/context/UserTypeContext";
import {
  getOwnerReplySignature,
  getSeenOwnerReplySignatures,
  isOwnerReplyStatus,
  OWNER_SERVICE_REPLY_SEEN_EVENT,
} from "@/app/components/dashboard/notifications/serviceRequestNotifications";
import { sidebarConfig } from "./sidebarconfig";
import SidebarItem from "./SidebarItem";
import styles from "./Sidebar.module.scss";

interface SidebarProps {
  isOpen: boolean;
  toggleSidebar: () => void;
  closeConciergeDrawer?: () => void;
  className?: string;
  mobileBreakpoint?: number;
  conciergeBranding?: boolean;
}

const roleLabels: Record<string, string> = {
  admin: "global",
  owner: "propriétaire",
  concierge: "concierge",
  provider: "artisan",
};

const roleThemeClasses: Record<string, string> = {
  admin: styles.adminTheme,
  owner: styles.ownerTheme,
  concierge: styles.conciergeTheme,
  provider: styles.providerTheme,
};

const Sidebar: React.FC<SidebarProps> = ({ isOpen, toggleSidebar, closeConciergeDrawer, className = "", mobileBreakpoint = 900, conciergeBranding = false }) => {
  const { userType } = useUserType();
  const { theme } = useTheme();
  const pathname = usePathname();
  const query = useSearchParams().toString();
  const navigationKey = `${pathname}?${query}`;
  const previousDrawerLocation = useRef(navigationKey);
  const [ownerGroup, setOwnerGroup] = useState<{ key: string; label: string | null } | null>(null);
  const isConcierge = userType === "concierge";
  const { preferences: { mode, showFavorites }, updatePreference, account } = useConciergePreferences(isConcierge);
  const conciergeItems = isConcierge ? sidebarConfig.concierge : [];
  const conciergeGroups = conciergeGroupsForMode(sidebarConfig.concierge, mode);
  const sections = conciergeGroups.flatMap(group => group.section ? [group.section] : []);
  const [storedGroups, saveGroups] = useLocalPreference(conciergeKey(account, "groups:" + mode));
  const [storedFavorites, saveFavorites] = useLocalPreference(conciergeKey(account, "favorites"));
  const favoriteIds = parseNavigationFavoriteIds(storedFavorites, conciergeItems.map(item => item.path));
  const favoriteItems = favoriteIds
    .map(id => conciergeItems.find(item => item.path === id))
    .filter((item): item is typeof sidebarConfig.concierge[number] => item !== undefined);
  const favoritesHeadingId = useId();
  const openConciergeGroups = mode === "expert" && storedGroups === null
    ? sections : parseConciergeGroups(storedGroups, sections);
  const groupContext = JSON.stringify([account, mode, navigationKey]);
  const [collapsedActiveGroup, setCollapsedActiveGroup] = useState<string | null>(null);
  const [previousNavigation, setPreviousNavigation] = useState(groupContext);
  if (previousNavigation !== groupContext) {
    setPreviousNavigation(groupContext);
    setCollapsedActiveGroup(null);
  }
  const isConciergeWorkspace = conciergeBranding || userType?.toLowerCase().includes("concierge") || false;
  const [isMobileViewport, setIsMobileViewport] = useState(false);
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const managedDrawerOpen = (userType === "owner" || isConcierge) && isMobileViewport && isOpen;
  const [notificationCounts, setNotificationCounts] = useState<Record<string, number>>({});
  const [refreshTick, setRefreshTick] = useState(0);
  const isNocturneConcierge = isConciergeWorkspace && theme === "mucha-dark";
  const compact = isConcierge && !isMobileViewport && !isOpen;

  const menuItems =
    userType && sidebarConfig[userType as keyof typeof sidebarConfig]
      ? sidebarConfig[userType as keyof typeof sidebarConfig]
      : [];

  const conciergeActiveLabel = isConcierge ? getConciergeActiveLabel(menuItems, pathname, query, CONCIERGE_PROFILE_TAB_IDS) : undefined;
  const activeFavoritePath = showFavorites ? favoriteItems.find(item => item.label === conciergeActiveLabel)?.path : undefined;
  const ownerActivePath = userType === "owner" ? getOwnerActivePath(menuItems, pathname, query) : undefined;
  const activeGroup = menuItems.find(item => item.children && (item.path === ownerActivePath || item.children.some(child => child.path === ownerActivePath)))?.label;
  const openOwnerGroup = ownerGroup?.key === navigationKey ? ownerGroup.label : activeGroup;

  function renderConciergeLink(item: (typeof sidebarConfig.concierge)[number], favoriteIndex?: number) {
    const active = item.label === conciergeActiveLabel;
    return <ConciergeSidebarLink
      key={`${favoriteIndex === undefined ? "navigation" : "favorite"}:${item.path}`}
      item={item}
      active={active}
      currentPage={active && (favoriteIndex !== undefined || !activeFavoritePath)}
      compact={compact}
      count={item.notificationKey ? notificationCounts[item.notificationKey] ?? 0 : 0}
      onNavigate={() => { if (isMobileViewport) (closeConciergeDrawer ?? toggleSidebar)(); }}
      showFavoriteControl={showFavorites}
      favorite={favoriteIds.includes(item.path)}
      favoriteDisabled={!account}
      onToggleFavorite={() => saveFavorites(JSON.stringify(toggleNavigationFavorite(favoriteIds, item.path)))}
      reorder={!showFavorites || favoriteIndex === undefined ? undefined : {
        index: favoriteIndex,
        count: favoriteItems.length,
        onMove: direction => saveFavorites(JSON.stringify(moveNavigationFavorite(favoriteIds, item.path, direction))),
      }}
    />;
  }

  function restoreDefaultFavorites() {
    if (window.confirm("La liste de favoris par défaut est vide. Voulez-vous supprimer vos favoris actuels ?")) {
      saveFavorites(JSON.stringify([]));
    }
  }

  useEffect(() => {
    const navigated = previousDrawerLocation.current !== navigationKey;
    previousDrawerLocation.current = navigationKey;
    if (navigated && isConcierge && isMobileViewport && isOpen) closeConciergeDrawer?.();
  }, [closeConciergeDrawer, isConcierge, isMobileViewport, isOpen, navigationKey]);

  const loadNotificationCounts = useCallback(async (signal: AbortSignal) => {
    if (userType !== "concierge" && userType !== "owner") {
      setNotificationCounts({});
      return;
    }

    try {
      const endpoint =
        userType === "concierge"
          ? "/api/service-requests?view=concierge&limit=30"
          : "/api/service-requests?limit=30";
      const response = await fetch(endpoint, { cache: "no-store", signal });
      const payload = await response.json();
      if (signal.aborted) return;
      if (!response.ok) {
        throw new Error(payload?.error || "Impossible de charger les notifications.");
      }

      const items = Array.isArray(payload?.items) ? payload.items : [];
      if (userType === "concierge") {
        const pendingCount = items.filter(
          (item: { recipient_status?: string | null }) =>
            item.recipient_status === "sent" || item.recipient_status === "viewed",
        ).length;

        setNotificationCounts({ "concierge-requests": pendingCount });
        return;
      }

      const replyCount = items
        .filter(
          (item: { id: string; recipients?: Array<{ id?: string | null; status?: string | null }> }) =>
            Array.isArray(item.recipients) &&
            item.recipients.some((recipient) => isOwnerReplyStatus(recipient.status)),
        )
        .filter((item: { id: string; recipients?: Array<{ id?: string | null; status?: string | null }> }) => {
          const seenReplySignatures = getSeenOwnerReplySignatures();
          return !seenReplySignatures.has(getOwnerReplySignature(item));
        }).length;

      setNotificationCounts({ "owner-service-replies": replyCount });
    } catch {
      if (!signal.aborted) setNotificationCounts({});
    }
  }, [userType]);

  useEffect(() => {
    const mobileQuery = window.matchMedia(`(max-width: ${mobileBreakpoint}px)`);
    const syncViewport = () => setIsMobileViewport(mobileQuery.matches);

    syncViewport();
    mobileQuery.addEventListener("change", syncViewport);
    return () => mobileQuery.removeEventListener("change", syncViewport);
  }, [mobileBreakpoint]);

  useEffect(() => {
    if (isOpen && isMobileViewport) {
      document.body.style.overflow = "hidden";
    } else {
      document.body.style.overflow = "";
    }
    return () => {
      document.body.style.overflow = "";
    };
  }, [isOpen, isMobileViewport]);

  useEffect(() => {
    if (!managedDrawerOpen) return;
    const previousFocus = document.activeElement;
    closeButtonRef.current?.focus();
    return () => {
      if (previousFocus instanceof HTMLElement && previousFocus.isConnected) previousFocus.focus();
    };
  }, [managedDrawerOpen]);

  useEffect(() => {
    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape" && isOpen && (!isConcierge || isMobileViewport)) {
        toggleSidebar();
      }
    };

    document.addEventListener("keydown", handleEscape);
    return () => document.removeEventListener("keydown", handleEscape);
  }, [isConcierge, isMobileViewport, isOpen, toggleSidebar]);

  useEffect(() => {
    const controller = new AbortController();
    let loading = false;
    const refresh = async () => {
      if (loading) return;
      loading = true;
      try {
        await loadNotificationCounts(controller.signal);
      } finally {
        loading = false;
      }
    };

    const initialLoad = window.setTimeout(refresh, 0);
    const interval = userType === "concierge" || userType === "owner"
      ? window.setInterval(refresh, 30000)
      : undefined;

    return () => {
      window.clearTimeout(initialLoad);
      window.clearInterval(interval);
      controller.abort();
    };
  }, [loadNotificationCounts, refreshTick, userType]);

  useEffect(() => {
    if (typeof window === "undefined") return;

    const handleOwnerRepliesSeen = () => {
      setRefreshTick((current) => current + 1);
    };

    window.addEventListener(OWNER_SERVICE_REPLY_SEEN_EVENT, handleOwnerRepliesSeen);
    return () => {
      window.removeEventListener(OWNER_SERVICE_REPLY_SEEN_EVENT, handleOwnerRepliesSeen);
    };
  }, []);

  return (
    <>
      {isOpen && isMobileViewport ? (
        <div
          className={`${styles.overlay} ${userType === "owner" ? styles.ownerOverlay : ""}`}
          onClick={toggleSidebar}
          role="button"
          tabIndex={-1}
          aria-label="Fermer la sidebar"
        />
      ) : null}
      <aside
        className={`${styles.sidebar} ${className} ${isOpen ? styles.open : styles.closed} ${userType === "owner" && isMobileViewport ? styles.ownerDrawer : ""} ${userType ? roleThemeClasses[userType] || "" : ""
          }`}
        aria-label="Sidebar"
        data-compact={compact ? "" : undefined}
        inert={isMobileViewport && !isOpen ? true : undefined}
        onKeyDown={managedDrawerOpen ? (event) => {
          if (event.key !== "Tab") return;
          const controls = Array.from(event.currentTarget.querySelectorAll<HTMLElement>("a[href], button:not(:disabled)"))
            .filter((item) => item.tabIndex >= 0 && !item.closest("[inert]") && item.getClientRects().length > 0);
          const first = controls[0];
          const last = controls.at(-1);
          if (event.shiftKey ? event.target === first : event.target === last) {
            event.preventDefault();
            (event.shiftKey ? last : first)?.focus();
          }
        } : undefined}
      >
        {isNocturneConcierge && <ConciergeOrnament kind="frieze" className={styles.conciergeFrieze} />}
        <div className={styles.header}>
          {userType === "owner" || isConciergeWorkspace ? (
            <div className={styles.ownerBrand} aria-label={isConciergeWorkspace ? "PlanetLS - Espace concierge" : "PlanetLS - Espace propriétaire"}>
              <Image
                src="/logo/Logo%20PlanetLS%20_%20globe%20dor%C3%A9%20et%20%C3%A9l%C3%A9gance%20verte.png"
                alt="PlanetLS"
                width={176}
                height={59}
                className={styles.ownerBrandLogo}
                priority
              />
            </div>
          ) : (
            <span className={styles.title}>
              {userType ? `Espace ${roleLabels[userType] || userType}` : "Chargement..."}
            </span>
          )}
          <button
            type="button"
            ref={closeButtonRef}
            onClick={toggleSidebar}
            className={styles.closeBtn}
            aria-label={compact ? "Déployer la sidebar" : "Fermer la sidebar"}
            aria-expanded={isOpen}
          >
            {compact ? <FiChevronRight className={styles.closeIcon} aria-hidden="true" /> : <FiX className={styles.closeIcon} aria-hidden="true" />}
          </button>
        </div>

        <div className={styles.sidebarBody}>
        {isConcierge && !compact && (
          <label className={styles.conciergeMode}>
            Mode d’affichage
            <select value={mode} disabled={!account}
              onChange={event => updatePreference("mode", normalizeDisplayMode(event.target.value))}>
              {displayModeOptions.map(option => <option key={option} value={option}>{displayModes[option]}</option>)}
            </select>
          </label>
        )}
        <nav className={styles.nav}>
          {isConcierge && showFavorites && favoriteItems.length > 0 && (
            <section className={styles.conciergeFavorites} aria-labelledby={favoritesHeadingId}>
              <h2 id={favoritesHeadingId} className={styles.conciergeFavoritesHeading}>Mes favoris</h2>
              <ol className={styles.conciergeFavoritesList}>
                {favoriteItems.map((item, index) => <li key={item.path}>{renderConciergeLink(item, index)}</li>)}
              </ol>
              {account && favoriteItems.length > 0 && (
                <button type="button" className={styles.conciergeFavoritesReset} onClick={restoreDefaultFavorites}>
                  Restaurer les favoris par défaut
                </button>
              )}
            </section>
          )}
          {isConcierge ? conciergeGroups.map(({ section, items }, index) => {
            if (!section) return items.map(item => renderConciergeLink(item));
            const groupId = `concierge-sidebar-group-${index}`;
            const active = items.some(item => item.label === conciergeActiveLabel);
            const open = (active && collapsedActiveGroup !== section) || openConciergeGroups.includes(section);
            const count = items.some(item => item.notificationKey === "concierge-requests")
              ? notificationCounts["concierge-requests"] ?? 0 : 0;
            return (
              <div key={section} className={styles.conciergeGroup}>
                <button type="button" className={styles.conciergeGroupToggle} hidden={compact}
                  data-active={active && !open ? "" : undefined}
                  aria-expanded={open} aria-controls={groupId}
                  onClick={() => {
                    if (active) setCollapsedActiveGroup(open ? section : null);
                    const next = open ? openConciergeGroups.filter(value => value !== section) : [...openConciergeGroups, section];
                    saveGroups(JSON.stringify(next));
                  }}>
                  <span>{section}</span>
                  {!open && count > 0 && <span className={styles.conciergeGroupBadge} aria-label={`${count} demandes`}>{count > 9 ? "9+" : count}</span>}
                  <FiChevronDown className={open ? styles.rotate : undefined} aria-hidden="true" />
                </button>
                <div id={groupId} hidden={!compact && !open}>{items.map(item => renderConciergeLink(item))}</div>
                {isNocturneConcierge && !compact && <ConciergeOrnament kind="separator" className={styles.conciergeSeparator} />}
              </div>
            );
          }) : menuItems.length === 0 ? (
            <p>Aucun menu disponible</p>
          ) : (
            menuItems.map((item) => {
              const isOwnerBottomItem = userType === "owner" && item.section === "En bas";

              return (
                <div
                  key={item.label}
                  className={isOwnerBottomItem ? styles.ownerBottomGroup : undefined}
                >
                  {userType === "owner" && item.section && !isOwnerBottomItem ? <p className={styles.sectionLabel}>{item.section}</p> : null}
                  <SidebarItem
                    item={item}
                    toggleSidebar={userType === "owner" ? () => { if (isMobileViewport) toggleSidebar(); } : toggleSidebar}
                    notificationCounts={notificationCounts}
                    ownerNavigation={userType === "owner" ? {
                      activePath: ownerActivePath,
                      open: openOwnerGroup === item.label,
                      onToggle: () => setOwnerGroup({ key: navigationKey, label: openOwnerGroup === item.label ? null : item.label }),
                    } : undefined}
                  />
                </div>
              );
            })
          )}
        </nav>

        {isConciergeWorkspace ? (
          <div className={styles.conciergeSidebarBottom}>
            {isNocturneConcierge ? <>
              <ConciergeMuchaIllustration
                src="/ornements/%C3%89l%C3%A9gie%20lunaire%20Art%20Nouveau.png"
                className={styles.conciergeIllustration}
              />
              <ConciergeOrnament kind="botanical" className={styles.conciergeBotanical} />
            </> : <div className={styles.conciergeOrnament} aria-hidden="true">
              <Image
                src="/ornements/Ornement%20botanique%20dor%C3%A9%20sur%20fond%20indigo.png"
                alt=""
                width={941}
                height={1672}
                sizes="140px"
              />
            </div>}
          </div>
        ) : null}
        </div>

      </aside>
    </>
  );
};

export default Sidebar;
