# Changelog

Notable changes to the zPodFactory web UI, newest first. Format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/); versions follow
[Semantic Versioning](https://semver.org/spec/v2.0.0.html). The version lives in
`package.json` only, its git tag is `vX.Y.Z`, and the About page shows it through
`__APP_VERSION__` (Vite `define`).

Entries describe what changed for the person using the web UI: a page, a dialog, a column, a
connection setting. The commit history has the reasoning. The `0.x` line stays pre-1.0 while
the shape of the UI can still move; a change that breaks a saved target, a URL someone may
have bookmarked or an environment variable is named in a **Breaking** section, which is what
warns a reader, not the digit.

**Cutting a release.** Changes land under `[Unreleased]` as they are made. When enough has
accumulated, `python3 tools/release.py X.Y.Z --push` does the rest: `[Unreleased]` becomes
`[X.Y.Z] — date`, `"version"` moves in `package.json` and `package-lock.json`, `npm run build`
must pass, the commit is tagged `vX.Y.Z` and pushed, and the tag publishes this file's section
as the GitHub release note (`.github/workflows/release.yml`, `tools/release_notes.py`). The
script refuses a dirty tree, an empty `[Unreleased]` (`--from-commits` fills it from the
commits), a version not above the last tag, a tracked `.env`, log, `dist/`, `docs/` or `runs/`,
and any string from the local `.release-denylist`; `--check` runs the same rules, and CI runs
it on every push. Preview a note with `python3 tools/release_notes.py X.Y.Z`.

## [Unreleased]

### Added

- Endpoint maintenance (needs zpodcore with the `MAINTENANCE` endpoint status): a superadmin
  puts an endpoint in maintenance, or ends it, from its page (Maintenance / End maintenance, with a
  confirmation), as `zcli endpoint maintenance on|off` does. Its yellow MAINTENANCE status explains
  on hover what it blocks, and the endpoint page says it too. When every endpoint is in
  maintenance, the zPods page's Create is locked (dimmed yellow, a lock, the same hover card);
  otherwise zPod create greys that endpoint out. A zPod on it shows a notice linking to the
  endpoint, its Destroy and Add Component are locked the same way, and component remove is hidden.
  A refused action shows zpodapi's message as is ("Endpoint X is in maintenance, please contact an
  administrator."), and the Dashboard lists the endpoint under Needs attention.
- About: an "API docs" row under This instance links the factory's Swagger UI, ReDoc and
  `openapi.json`, so the API reference is one click away instead of a URL to remember.
- About: the zcli quick start card ends with an "AI agent skill" panel that links the install
  guide of zpodcore's `skills/zpodfactory` (after zpodcore 0.99.0), the skill that lets Claude
  Code, opencode, pi or any agent drive the factory as you. It sits next to the zcli factory and
  token it connects with, so an AI agent user finds it where they set up zcli.

### Changed

- zPod create: the Profile field has a search box. Type part of a name (several words narrow it
  further), move with ↑↓ and pick with ↵, so a long profile list no longer means scrolling. The
  hover card beside each profile is gone; the topology preview below the field shows the picked
  profile's components.
- The user, group, profile and component lists have the same search box as zPod create's Profile: on
  Access (Grants, Endpoints matrix and Access Map's user or group, zPods matrix's owner, a group's
  Add member), in the add user or group dialogs of a zPod's and an endpoint's permissions, in the
  zPods page's profile filter, and in a zPod's Add Component, whose enabled components keep their
  type and version headings ("esxi 8.x") while filtered, as users and groups keep theirs.
- Components: the Profiles count opens its list of profiles from anywhere in its cell, not only
  over the number itself, so the hover card no longer needs a precise aim.

### Fixed

- Destroying a zPod, and a create refused for another reason than a name conflict or bad input,
  now show zpodapi's message instead of a bare "Failed", so a refusal says why.
- The Prefect links (a zPod's activity "Open in Prefect", Metrics' "Prefect UI ↗", the failed
  deploys' runs) open Prefect's new UI under `/v2` from Prefect 3.8 on, where it is the default:
  Prefect only redirects its bare root there, so a run's page without `/v2` opened the old UI.
- Endpoint create: a network whose first octet is 128 or more (`172.31.128.0/17`,
  `192.168.0.0/16`) is accepted instead of refused as "Host bits set": the live check compared
  the address with a signed JavaScript bitmask, which never matched above 127.
- Profile create: the mandatory zcore step starts on the newest enabled zcore instead of the
  oldest, and the zcore versions sort by number (13.10 after 13.7), so a new profile picks up a
  freshly enabled zcore without changing it by hand.

## [0.99.0] — 2026-11-30

The 1.0 candidate: every page reviewed and reworked. The Dashboard shows what needs
attention, the zPods page has Table and List views, and a zPod's page is split into tabs
with its usage and activity. A new Metrics page covers zPods, endpoints and the engine.
Profiles can be imported from the public Marketplace, and Access replaces Users and Groups.
Needs zpodcore 0.99. Still some work to do before 1.0, but we are getting close.

### Added

- Metrics Endpoints: memory saved by transparent page sharing. The memory chart's tooltip gives
  it, and the Breakdown draws it as a "shared (TPS)" layer taken out of "not backed", which
  until now hid that guest memory the hosts back only once.
- Preferences: seven more choices, each saved in this browser. The landing page after connecting
  (Dashboard, zPods or Metrics); whose zPods the zPods page lists (everyone's or mine); whether
  Components lists Active or All and groups versions; the range Dashboard/Metrics and the Usage
  tabs open on (the last one used, or a fixed 24h/7d/30d/12m); and how times read ("2h ago" or
  the date and time) and in which zone (the browser's or UTC, to line up with engine and vCenter
  logs). A link that sets a filter still wins over its default. The dialog is split into General,
  Pages and Ranges & time tabs, each setting with a line on what it changes.
- Metrics: an Endpoints tab (superadmins): for each endpoint, three filled charts of CPU, memory
  and datastore used as a share of its capacity over the range, against an 80% line, and a link to its
  Usage tab, so how full the endpoints have been reads next to the rest. It sits before the Engine
  tab, now named Engine (Prefect) after what runs it. CPU also draws its VMs' demand as a dashed
  line, so demand above used reads as contention; memory adds its demand dashed and lists what the
  hosts reclaimed in its tooltip and opens the same Breakdown as a zPod's Usage (active, idle, ballooned, compressed,
  swapped against allocated); datastore adds provisioned, thin space included.
- One hover card everywhere: charts list every series (stacked ones in stack order with a
  total), tiles and bars show what is behind them, and plain hints follow the pointer in the
  same dark card instead of the browser's tooltip; buttons and links say what they do to screen
  readers instead.
- zPod Usage tab: memory reads consumed, active and reclaimed (ballooned, compressed, swapped),
  per VM on the memory tile, in the chart's tooltip and in a stacked breakdown card with a
  scale toggle. A Copy password pill sits beside Destroy on every tab.
- zPods page: status tiles that filter, vCPU and memory totals of the zPods shown, Footprint
  and Age columns (amber from 14 days, red from 30).
- Endpoints: per endpoint, its name (the link to its page), status and last vCenter / NSX check,
  then load, zPods, hosts, subnets and contention tiles styled like the other pages' tiles (and its
  Usage tab's panels, hosts table and charts as rounded cards on the page, no darker boxes in a card); a page per endpoint with Overview, Networks, Usage and Permissions tabs.
  A tile opens its section on that page and outlines it for 3 s, so the figure clicked is easy to find.
  Users who aren't superadmins (usage figures are superadmin only) get a Your zPods tile in the same style
  instead of a bare line of text that named the vCenter host.
  An endpoint whose last collection read vCenter but missed a section (hosts, datastore, VM or vApp list)
  shows an amber vCenter dot with the failed sections in its hover card, and lands in the dashboard inbox as
  "Endpoint partly read" (a warning, not "Endpoint health"); the figures that section feeds read "—" and
  leave a gap in the charts instead of dropping to zero.
  Hosts over time is a 3×2 grid: CPU used or demand, memory, VMs on stacked per host, CPU
  contention, TPS saved, memory reclaim.
- Metrics: Usage-style tiles; dismiss failed runs and failed downloads (superadmins); library
  free space coloured by GB left; component usage in reclaim priority (no profile and rarely
  deployed first) with themed checkboxes; deploy-time ranges (p10–p90) on hover; charts that
  fill their cards; heaviest zPods and footprints coloured lighter to heavier.
- Factory (superadmins only: hidden from the sidebar and search for everyone else, its URL opens the dashboard): Usage-style tiles, Active zPods opens the list, deploy failures with links to their
  Prefect runs, Library free flashes the storage card on Metrics, and an Uptime · updates tile
  (pending reboot, upgradable Debian and third-party packages) from the appliance's host status.
- Profiles: use per profile (zPods, deploys, success, median deploy, footprint: the profile's own
  vCPU and memory), ready / missing badges, unused tag, sort and filters; missing components boxed in
  red on the trunk diagram. The footprint sort orders by that memory, then vCPU. An expanded
  profile shows its use as four one-line tiles (zPods active, which opens the list; success; median
  deploy; size per zPod), the detail on hover, label first: deploys and last deploy, runs succeeded
  and failed, the VMs, vCPU, memory and disk (median deploy has no card, it would only repeat it).
- Profile sizes count disks the way zpodcore deploys them: a profile's vDisks size Hard disk 2
  onward and the OS disk keeps the library's size (a profile that set vDisks used to lose its OS
  disk from the total), so zcore's 1 TB filer disk, now in its library sizing, counts too. The
  editor labels the field "vDisks from disk 2", and "Filer disk (GB)" on the zcore line (1024 when empty);
  only that first entry counts for zcore, as zpodcore ignores the rest.
- zPod Storage tab: each disk box is as wide as its longest line, so the disk size no longer
  wraps onto a second line and NFS folder and export names show in full instead of truncated.
- zPod Usage tab: an (i) on Prov. GB explains that it is datastore space, so on vSAN it follows
  the Storage Policy (FTT=1 mirroring counts each disk twice), and the figures no longer look wrong.
- Components: a component's hover card links its product page from the library (`component_url`,
  zpodcore d25aa0a), so the vendor docs are one click away.
- Every hover card and chart tooltip reads label first, then its value ("on disk 1.7 GB", not
  "1.7 GB on disk"), the way a list of attributes reads; long values wrap instead of widening the
  card, and chart tooltips keep their values right-aligned in a column. When some rows carry a colour dot, the others keep its
  space, so the values stay in one column.
- Usage charts (zPod, endpoint, hosts, memory): the tooltip stays pinned above the plot's top-left
  corner while the cursor moves, so only its values change instead of the card sliding along.
- zPod Activity: an operation's timeline puts each component's prep step on that component's row
  instead of an empty row of its own (a row with nothing to draw is left out, as when several
  components share a version), and no longer draws instant steps (prescripts, finalize…) as
  dark slivers. Hovering a row opens one card with that row's bar zoomed to its own span, and
  its steps in order below as the legend (colour, name, duration, when it started within the row,
  failed or cancelled if so), instead of one hover per thin segment.
- zPod Components: the ssh and talosctl chips copy the whole command (`ssh root@host`,
  `talosctl -n host …`), ready to paste, not just what follows the chip's label.
- Libraries: components, disk and resync tiles, per-library figures, git commit and commits
  behind, newer versions available with Enable. The git state is a commit tree in the house tree style,
  newest at the top: the commits a resync would pull ("not pulled"), the library's own ("current"), and
  the 3 before it, each with its short sha (a link to the commit on GitHub), message and age.
- Libraries: Enable on a newer version fades its row out, and the version is no longer offered
  while it downloads, instead of staying listed until the download finished.
- Components: headers stay on one line and the download bar is wider, as the Description column no
  longer squeezes the others; picking All or Enabled is remembered for the next visit (it changes the
  "Components: shown" preference), and Reset filters, right of the filter row, clears the search,
  status and library filters.
- Components: status tiles that filter, versions grouped by name, size and usage columns, a
  download bar with GB, speed and time left, Retry and Dismiss on a failure, an info card, and
  bulk enable / disable. Disabling a component a profile or a live zPod uses is refused with their
  names; superadmins can tick Force in the dialog to disable it anyway.
- zPods: on a building zPod's row, a figure with its own card (footprint, status, age) shows only
  that card; the Build Progress card opens on the rest of the row, not on top of it.
- Components: a failed download says what it likely means and what to do (renew the token, Retry,
  or download the file yourself and Upload it under the name shown), with an Upload link beside
  Retry, since "failed: unknown" alone left no next step. A file the depot no longer has (404) shows as
  not found, and every download failure is red, not only the unknown one.
- Settings: groups, search, typed values (switches, days, SSH key fingerprints), modified and
  custom badges with Reset, masked licenses, what each retention setting keeps and would drop.
- Users: tiles that filter, zPods against quota, footprint, deploys, stale and never-logged-in
  tags, a Max zPods field.
- Access replaces Groups: group cards with their grants and members' activity, a preview of
  who loses what on remove or delete, endpoints and zPods matrices, and Check a user with an
  access map.
  Users moves into Access as a tab (old /users links redirect), after a new Overview tab with the
  user and group tiles, so who has access and to what lives on one page. A user tile opens the
  Users tab filtered, with "Show all" to clear it; the tabs themselves carry no tiles.
  "Check a user" becomes "Access Map" and maps a group too (its grants, which every
  member gets, and its members); it and the Endpoints matrix pick from one users / groups list, the
  matrix with All users or All groups as rows, so a group's own reach is visible without a member.
  Links in the map that skip a column run through the gaps between its boxes, never across one.
  A Grants tab edits access from one user's or group's side: a switch per endpoint (deploy on it)
  and a none / user / admin / owner choice per zPod, with what comes through a group shown beside
  it; removing a zPod's only owner asks first. No more going endpoint by endpoint, zPod by zPod.
- Dashboard: Me / Factory scope, an attention inbox, fixed profile colours, capacity per endpoint
  (CPU, memory and zPod datastore against what the cluster has, no guess at how many zPods fit),
  footprint and age in Recent zPods.
- About: versions with update badges, this instance (install date, stack version, uptime),
  what's new in the running version, a zcli quick start and Copy support info.
- zPods page: a List view next to the Table; Preferences sets the view the page opens in, and
  the page's toggle switches for that visit. Each zPod is a row with its status as a colored bar
  (striped and moving while it builds or is deleted), its live components in their topology
  colors (a building zPod also shows what is still to come), a status badge under its name and domain
  when it is not ACTIVE (deleting, building, failed), its /24 and the user networks it
  routes globally, endpoint, owners and age, so a whole factory reads at a glance. In both views,
  resting anywhere on a building zPod's row but its networks opens the build's progress, and resting on a zPod's networks opens, under the cursor, a short summary for
  administrators: a small network diagram (the zPod's
  segment as a vertical 802.1Q trunk, a line per VLAN, mgmt's native one muted, with the NSX T1
  (and its uplink to the endpoint's T0 and the fabric) and zcore tapping it: eth0 untagged on
  mgmt, an eth1 port in its VLAN's color for each VLAN /26, then for each user network routed
  globally, each with zcore's address on it and the subnet it routes), each storage's usage (a
  network or a storage opens in the zPod's Networks or Storage card); the row already shows the
  endpoint, owners and age, so the summary does not repeat them. The Columns menu applies to
  both views.
- zPods page and zPod detail page: profile, endpoint and owner names are links. They open the
  Profiles, Endpoints or Users page scrolled to that item and outlined for a few seconds (a profile
  also opens expanded), as a group badge already does on the Users page. A network opens the zPod's Networks table with
  it outlined; the zPod's /24 frames its whole zPod Networks group.
- Dashboard: each count opens the zPods page on that status and lists its zPods on hover; a
  profile's bar opens the zPods page filtered on it and lists its zPods as a tree, and so does each
  row of the new zPods per Endpoint card. A Needs attention strip appears only when a zPod failed
  or has components down. Recent zPods spans the page with the last 10, now with their owners
  and the time since each was deployed, profile, endpoint and owner as links, a Network column
  (the zPod's /24 and the user networks it routes globally, each opening its Networks table), and
  the zPod's summary on its Network cell and, as on the zPods page, a building zPod's progress
  anywhere else on its row.
- Endpoints page: an Advertised networks section on each endpoint. Its zPod range is drawn as a
  map of /24s, each zPod's in its status color (pulsing while it builds or is deleted) and marked with how many user networks it
  advertises globally (the zPod's summary on hover, its page on click), with how many
  are used; below it, the user networks the zPods route globally, which sit
  outside that range, as a tree that grows downward however many zPods advertise: physical
  network, the endpoint's T0, each zPod's T1 and the networks it advertises. A zPod outside the range, or a user network inside it, is
  flagged.
- Libraries page: each library shows how many components it holds and how many are active,
  refreshed with the page, so a resync's new components show as they land (after a resync the
  number pops as it changes); it opens the Components page on that library.
- Components page: a library filter next to the status one, as the zPods page's profile filter
  (offered when there is more than one library, highlighted while it narrows the list).
- Components page: deleted components are no longer listed, counted or offered in the filters, and
  the Status column says ACTIVE or INACTIVE instead of the download's NOT_STARTED or COMPLETED;
  it shows the download only while one runs (its progress) or after one failed (the reason on
  hover). The table keeps every column and fits its card instead of scrolling sideways: the
  description takes the room the others leave and truncates (the full text on hover).
- Factory page: an Instance statistics strip under the Target and User cards, over the last 7
  days, 30 days or 12 months: zPods active now and the range's peak, zPods created and deleted,
  deploy failures as a count and a rate (each with a sparkline, its values on hover), the top 3
  profiles and the median zPod lifetime, so how the factory is used shows at a glance. It reads
  zpodcore's new `/stats/overview` and refreshes every minute; the range is remembered per browser.
- zPod page: an Activity card, the zPod's log of what people changed (networks, DNS, storage,
  components, permissions) and what the engine ran (deploys, destroys, disk and routing
  operations), newest first, with filters by area. An operation opens into a Gantt of its steps,
  one row per component (deploy, postscripts, config_scripts), and a change into its details; a
  Log view shows the same as syslog-style lines. While the zPod builds or is deleted the card
  follows it live every 5 s; a run a destroy stopped shows as cancelled, not failed.
- Metrics page, in the sidebar for everyone, over the last 7 days, 30 days or 12 months (the
  range the Factory page uses too). Overview: active zPods, flow run success, users and library
  components, zPods created and deleted, flow runs by final state, top profiles, and the
  components downloaded out of those the catalog offers, with the failed downloads named.
  zPods: concurrent zPods, lifetimes and zPods by profile. Engine: success rate, deploy and destroy times, runs per flow and how long
  each component takes to deploy and run its postscripts. Superadmins also see the top owners,
  zPods per endpoint, what the engine runs right now with the workers online, and the latest
  failures. The figures leave out the zPods and users the instance excludes (its e2e- test
  zPods, say), which the page names, with a switch to count them too.
- Metrics page: the library's storage, free space against zcli's thresholds (warning under 20%
  free, critical under 10%), the space per component type and the free space over the range.
  Under it, each downloaded component's size, use in the range, the zPods holding it, when it
  was last used, the profiles that deploy it, and whether a newer version is downloaded. One
  in no profile, in no zPod and idle 30, 90 or 180 days is marked reclaimable, and a superadmin
  can select those and disable them in one go, which deletes their files.
- Factory page: an Instance row under the instance statistics, live every 5 seconds: the
  server's CPU with its load against its CPU count, its memory, and the library's free space
  (warning under 20% free, critical under 10%, linking to its history on the Metrics page). Under them, their
  history over 24 hours (every 5 minutes, the default), 7 days, 30 days or 12 months,
  with the peak beside the average once samples are rolled up.
- Hovering, focusing or tapping a usage bar or figure (a zPod's Usage tab, the Factory
  Instance tiles, an endpoint's Usage) opens a card with the numbers behind it, and every bar
  shows its full track with the percentage beside it.
- zPod page, Activity, for superadmins: an "Open in Prefect" link on each operation, in the
  Timeline and Log views, to its flow run in the engine's Prefect UI. It is set with
  ZPODWEB_PREFECT_UI_URL; without it there are no links.
- zPod page, Activity: the timeline and the log grow to their full length in the page instead
  of scrolling inside the card, the log follows new lines only when the page is already at the
  bottom, and "Load older" brings earlier events.
- Profiles page: each profile shows its size, VMs, vCPU, memory and disk, from each component's
  own sizing in the profile or else its size in the library (read from its OVA), with the
  breakdown per VM on hover. A "+" remains only where neither knows the size, as for a vcsa.
- Endpoints page, for superadmins: a Usage section on each endpoint, its cluster's CPU, memory
  and zPod datastore against their physical capacity (used, demand and what VMs were given, with
  the overcommit ratios), how much of the cluster's vCPU goes to zPods, and their history over
  24 hours (every 5 minutes, the default), 7 days, 30 days or 12 months, with gaps where the
  endpoint could not be read.
- Endpoints page, Usage: the memory transparent page sharing saves (and their share of consumed
  memory) and the memory taken back from VMs (ballooned and swapped flagged when above zero,
  compressed), a Contention row (CPU ready with the worst host, CPU latency, memory latency,
  worst disk latency) colored against rule-of-thumb thresholds given in each tile's card, and
  their history.
- Endpoints page, Usage: a Hosts table, one row per host at the latest collect (status, CPU and
  memory against capacity, VMs, vCPU, TPS saves, CPU ready and disk latency colored by the same
  thresholds, everything else in its card), the busiest host marked, and a balance line with
  DRS and the spread between the hosts in service, flagged when the hosts are out of balance
  and DRS does not move VMs: cluster totals can hide one host doing all the work. Under the
  endpoint's history, the same hosts over the range in small multiples (CPU, memory, CPU ready,
  TPS saves, VMs), one line per host name: a host replaced under the same name continues its
  line, one that left the cluster is drawn dashed up to when it was last seen, and clicking a
  host highlights it in every chart.
- zPod page: a Resources card, the zPod's VMs as vCenter sees them (vCPU, memory, NICs, disks,
  storage provisioned and committed, CPU and memory used), flagging a VM resized in vCenter since
  the deploy, with a Refresh that reads vCenter right away and the zPod's CPU, memory and storage
  (used against provisioned) history (24 hours by default). A vcsa, installed on a nested ESXi,
  shows as nested rather than unsized. Its vCPU figure draws one bar per vCPU, grouped per VM
  (powered-off VMs outlined), and its CPU figure gives the peak over the range shown.
- zPod page: its sections in tabs, Overview, Components, Networks & DNS, Storage & NFS, Usage
  and Activity, under a header that keeps the name, status, profile, endpoint, owners and
  Destroy in view. Overview opens on the network topology, then a strip with the components
  (how many active), the vCPU, memory and storage the zPod was given and its last activity
  (a link to the Activity tab), then its details and permissions. The tab is in the address
  (?tab=activity), so a link opens on it and Back returns to the previous one, and a tab's data
  loads only when it is opened. The Metrics page's tabs work the same way.
- Metrics page, for superadmins: the heaviest zPods right now and the average footprint of a zPod
  per profile, as deployed and as used.
- Profile Marketplace: Profiles → Browse Marketplace opens a gallery of ready-made profiles from
  the zPodProfiles catalog, with search, category and tag filters, a "ready to import" switch and
  sorting by latest published, recent updates, name or size. Each profile shows its topology the
  way the zPod page draws a network, a description, and where each of its components stands in
  this factory, so a lab can be set up without writing the profile by hand.
- Importing from the marketplace enables in one click the components the factory can download,
  shows their download progress, and asks for an upload when the factory cannot fetch a
  component itself or its download failed; Import unlocks once every component is active. The
  name and every action sit in a footer that stays in view (a fade marks more above it), one line
  per component with what to do on hover.
- The catalog comes from `ZPODWEB_PROFILE_MARKETPLACE_URL` (the public zPodProfiles on GitHub by
  default), and each browser can point at another one, a private fork for example, from the
  marketplace's Catalog source.

### Changed

- Metrics Engine: a flow with 5 or more open failures shows as one Latest failures line,
  "288× since 16:15" in red, its button "Dismiss 288" clearing them all; fewer stay one line
  each. A usage collection against an unreachable vCenter fails every 5 minutes and no longer
  buries the zPod deploy failures; "N of M open failures shown" counts the failures the lines
  cover.
- Factory: the Factory health tile is named Uptime & packages, after what it shows (days up,
  pending reboot, upgradable packages); its caption puts the auto-updates state and the
  packages still to upgrade on two lines, leaving out a zero count.
- Metrics and the Dashboard's stats offer a 24h range (hourly bars, 5-minute usage history) next
  to 7d, 30d and 12m.
- Profiles: a profile's footprint counts only the VMs the endpoint runs; nested components
  (nsx, vcd, vcsa… inside the ESXi hosts, placed as zpodcore places them) are listed in its hover
  card but left out of the totals, so it matches the Dashboard's live footprint.
- zPod Usage: the CPU column reads in GHz and, once zpodapi sends each VM's CPU ceiling, draws
  a bar of CPU used against it with demand faintly beyond (time spent waiting for a CPU), its
  figures in a hover card, like the Host memory column.
- Metrics, Engine (Prefect): Latest failures grows to fit instead of scrolling, and Dismiss all
  dismisses every open failure in the range in one go ("Dismiss all 30"), not just the 10 listed,
  which let the next 10 take their place; the panel says how many of the open ones it shows.
- Metrics, Engine (Prefect): Component deploy times add config scripts (a column, a peach segment
  and a line in the hover card) once zpodapi reports them, since NSX spends about 10 minutes there.
- Charts: clicking a chart's background no longer draws the browser's focus outline around it;
  the outline stays for keyboard focus.
- Metrics, Engine: the Running now tile links to the Prefect UI (superadmins, when
  ZPODWEB_PREFECT_UI_URL is set), since zPodEngine runs on it.
- Metrics, zPods: the Lifetime chart is titled How long deleted zPods lived and its bars read
  "lived <1h", "lived 1h–1d"…, since "<1h" alone read as deleted less than an hour ago.
- zPods list view: hovering a zPod shades the row without the blue border, like the other lists.
- Profiles: hovering the zPods active tile of an expanded profile darkens it a shade instead of
  turning it the profile card's colour, so it still reads as a tile.
- A tile picked as a filter wears the same mauve ring everywhere: the zPods status tiles were
  blue, and the Profiles tile now shows when it filters to the unused profiles.
- zPods: the vCPU allocated tile's hover card lists the zPods as a tree, most vCPU first, and the
  status tiles' cards list theirs the same way; each zPod name opens its page.
- Hover cards that list things use the tree everywhere: a library's types and largest downloads, a
  profile's missing components, the Groups tiles, the packages asking for a reboot, and what an
  access cell comes through.
- zPod Usage: the vCPU allocated tile draws one square per vCPU, on as few rows as the tile
  fits, each VM's vCPUs together and greyed when it is powered off, and its figure reads in vCPU like
  the other tiles carry their unit.
- zPod Usage: the resource tiles' captions sit at the foot of each tile, so they line up across
  the row whatever the tile draws above them.
- zPod Usage: the CPU used tile carries a small bar chart of the last 3 hours of CPU used, one
  bar per 5-minute sample refreshed with the tile, so the recent trend reads next to the figure;
  hover a bar for its time and value.
- zPod Usage: the VM table says which figures are disk (Disk prov. GB, Disk committed GB) and
  folds the Consumed, Active and Reclaimed memory columns into one Host memory column: a bar of
  active and consumed memory against the allocation, its figures in a hover card. The Memory
  allocated tile's hover card is a short summary instead of the same table again.
- Profiles: the Most deployed tile's hover card lists the top profiles as a tree, their deploy
  counts at the right, each name a link that opens and outlines that profile on the page.
- Metrics: the Library downloads widget is gone; the Library components tile says the same, and
  failed downloads are still listed, with Dismiss, on the Components page.
- Metrics, Component usage: the columns keep their widths when you sort, instead of the Profiles
  column growing several times over, and the profiles hover card lists them as a tree.
- Profiles: the Success hover card lists succeeded and failed only, each in its colour, failed
  in red even at zero, since the finished count was just their sum.
- zPods page: the profile, endpoint and owner filters and a sort menu sit in the toolbar for both
  views, so switching views keeps them in place; the table's Profile, Endpoint and Owner headers
  now sort like the others.
- A building zPod's progress bar moves at each stage instead of only when a component turns
  ACTIVE: 5% once the zPod leaves PENDING (its vApp and networking, before any component), then
  each component counts 30% of its share while BUILDING, 70% in POST_SCRIPTS, 90% in
  CONFIG_SCRIPTS and all of it once ACTIVE, on the zPods page, the zPod page and the Dashboard.
  The build tree starts with a "Network & vApp" step, so those first 5%
  read as work too.
- Every hover card waits the same 700 ms before opening (it used to vary from 150 to 700 ms by
  page), so sweeping the mouse across a page no longer pops cards open on the way. Button labels
  still show after 300 ms.

### Fixed

- zPods (list and table) and Dashboard: a zPod's age is coloured on the heat scale up to the
  factory's `zpodfactory_zpod_old_days` (green on day 1, yellow, peach, red from that many days)
  instead of amber at 14 and red at 30 days, and stays in the normal colour while the setting is
  0, its default.
- Prefect links (Metrics › Engine "Prefect UI", Activity runs, failed deploys) work on an upgraded
  install: without `ZPODWEB_PREFECT_UI_URL` in `.env`, zpodweb uses the Prefect UI the connected
  factory reports (zpodapi `/stats/about` `prefect_ui_url`); the `.env` value still overrides it.
- zPod Components tab: each component's status badge (Active, Building, …) has its own Status
  column before the actions instead of sitting before the hostname, so names and badges line up
  whatever actions a row has (zcore has no remove); Active is a badge too, not a dot.
- Header: the factory's hover card lists only what needs attention (reboot pending, packages,
  releases) when there is any, under a "Needs attention" title instead of the API URL.
- Components: a running download's bar is as narrow as the Scheduled badge it replaces, with only
  its speed and time left under it, so the columns no longer shift and the Action column stays in
  view on a 14" laptop screen.

## [0.3.1] — 2026-11-02

### Security

- Dependencies updated within their ranges (axios 1.21, react-router 7.18.5 and what they pull
  in), which clears every advisory `npm audit` reported against the shipped app.

### Fixed

- Dialogs that reset or load their fields when opened (add component, profile editor, profile
  import, API target) now do it before the first paint, so the previous values no longer flash
  for a frame.

## [0.3.0] — 2026-10-29

### Added

- Component placement and network (zpodcore 0.9.x): the Add component dialog and each profile
  item have a folded "Placement & network" section: nested or on the endpoint, a VLAN ID, and
  for nested components the portgroup, IP/prefix, gateway and DNS. Components with a fixed
  placement (zcore, vyos, vcsa, esxi, proxmox…) only take a VLAN ID. Without a vCenter in the zPod (or in an
  earlier step of the profile), Nested is not offered and the network fields stay off. VLAN ID
  and IP exclude each other, as zpodapi requires. Profile cards show these
  settings on each component, so a VLAN or endpoint profile reads at a glance.
- Host ID: right of the label, live as you type: the address the component gets when the host ID
  fits (green), else the network (the VLAN ID's, or mgmt) and the host IDs it takes
  (`vlan64 [66–126]`, red when outside). The profile editor knows the deploy networks (mgmt, 64,
  128, 192) and shows the address as `x.x.x.N`.
- Network Topology: a component on a VLAN network gets a VLAN badge under its IP (with the
  network's name for a user network); untagged components stay as they were.

### Fixed

- Profiles: saving a profile in the editor, importing one or copying its JSON keeps the
  placement and network settings zcli can now set on an item (`nested`, `network`, `vlan_id`,
  zpodcore 0.9.x), where it used to drop them silently.
- zPod components: a Talos component shows a copyable `talosctl` command under API Access
  instead of an empty credentials cell, and images with their own login user (ubuntu, zbox,
  RHCOS) show it.
- Adding or removing a component, and creating, updating, importing or deleting a profile, now
  show zpodapi's reason when it refuses, not only "Failed to …".

### Changed

- zPod detail page: the zPod's details, Permissions and Network Topology now come first, above
  Networks, Storage and Components, so who can use the zPod and its shape are seen first.
- Users page: superadmins get an amber shield before their name instead of a badge, and your own
  row is marked by a blue edge instead of a "You" badge, so the names read cleanly. Rows are
  tighter, and a user's group badges open that group on the Groups page.

## [0.2.0] — 2026-10-26

### Added

- **Users page.** Superadmins create users (the API token is shown with a copy button), edit
  them, reset their token, enable, disable or delete them, and see which groups each one
  belongs to; other users see and edit their own profile only.
- **Groups page.** Superadmins create, rename and delete permission groups and manage their
  members, so zPod and endpoint access can be granted to a team at once.
- **Endpoint access.** Each endpoint card gets an Access section where superadmins grant or
  revoke the users and groups who can see and use it.
- **zPod networks on the zPod detail page**, the web side of `zcli zpod network` (zpodapi with
  user networks). The Networks card, now full width, lists every network on zcore with its live
  status, grouped by kind (zPod networks, routed globally; zCore networks, local; user
  networks) in groups you can fold, remembered between visits. A maintainer adds a VLAN network
  (the dialog derives the subnet from the gateway, shows the usable range and how many IPs it
  holds, and catches reserved VLANs, duplicates and overlaps before sending), enables or
  disables it, turns masquerade on or off, and removes it; a superadmin advertises it to the
  NSX fabric or withdraws it, optionally as a dry run of the checks, and follows the routing
  run to its verdict, with the failing check shown when it fails. After a dry run passes,
  "Advertise for real" starts the real run at once.
- **A Topology tab in the Networks card** that draws zcore and everything upstream of it,
  with the T1's interface and address on the zPod segment, and for a picked network animates
  the path to the internet, from the fabric and to the management network, saying why each
  one works or is blocked. The tab, network and path are
  in the URL, so a link opens the same view.
- **zPod storage on the zPod detail page**, the web side of `zcli zpod disk`, `zcli zpod storage`
  and `zcli zpod nfs` (zcore with zboxapi 0.2.1). A Storage card under Networks lists the
  storages with their folders as a tree, each with a usage bar coloured by how full it is (the
  sizes on hover), its raw or LVM layout, mount, disk and NFS clients, and a pulsing dot on a
  folder some host has mounted (who, on hover), with its share (`zcore.<domain>:<path>`) one
  click from the clipboard; above it a line gives the NFS server's state,
  and below it come the blank and leftover disks and the system exports outside /FILER. A
  Layout tab draws each of zcore's disks with what is on it, and the space they add up to. A
  maintainer adds a storage on a new disk or a blank one (following the vCenter run, then
  zcore's steps), grows it, adds folders, changes their owner and mode, exports them to any
  host or chosen clients (the zPod's networks offered in one click, with ready-to-copy ESXi
  and Linux mount commands), deletes a storage either keeping its data on the disk or removing
  the disk too, after typing its name, and removes a blank or leftover disk. What cannot be
  changed (STORAGE01, NFS-01, the deploy's disks, system exports) shows disabled with the
  reason, and an older zcore gets a note instead of failing on click.

### Changed

- **The Network Topology card** lists every zcore interface grouped by kind with a live status
  dot, and its T1 static routes include the user networks that are advertised or being
  advertised.
- On a zPod whose zcore is older than 13.7, masquerade and enable/disable are shown as
  unavailable instead of failing after the click, since zboxapi before 0.2.0 has neither.
- **The zPods list's Networks column** shows only the zPod's own subnets, with the VLAN zpodapi
  reports, so a user network no longer appears there as "VLAN 0"; user networks are on the
  zPod's detail page.

## [0.1.0] — 2026-10-04

### Added

- **The web UI for zPodFactory**, as a React single-page application talking to `zpodapi`
  through a reverse proxy: dashboard, zPods and zPod detail, components, libraries, profiles,
  endpoints, factory settings, and an About page.
- **Several API targets.** Connection profiles (URL and token) are saved in the browser, one is
  active at a time, a single saved target connects on its own, and the tab title names the
  target you are on.
- **zPod lifecycle from the browser**: create with input groups that follow the factory's
  username-prefix restriction and default domain (the domain is editable by superadmins
  only), enable and disable components, and act on a zPod while its workflow runs without
  double-firing, since action buttons block until it completes.
- **zPod permissions on the detail page**: view, grant and revoke access for users and groups.
- **Endpoints CRUD**, with an optional vSphere Distributed Switch picked from the connected
  vCenter and shown on the endpoints page.
- **Component uploads** through an upload manager with chunked, resumable transfers, and a
  correct build-progress display when several components build in parallel.
- **Profiles**: import and export, where the export carries `host_id` when it is set so a
  profile re-imports as it was.
- **Superadmin views**: how many and which profiles depend on a component, with direct
  navigation to them.
- **Tables** sortable on every column, including creation date.
- **Catppuccin Mocha theme** across the app, with a themed scrollbar and the zPodFactory logo
  as the favicon.
- **Versioning and releases follow the shared zPodFactory standard.** The version comes from
  `package.json` and is shown on the About page; `tools/release.py` (cut, `--check`, `--draft`,
  `--from-commits`) and `tools/release_notes.py` are the same files as in every other
  repository, configured here for `package.json` and `package-lock.json`, and
  `.github/workflows/release.yml` publishes a tag's changelog section as its GitHub release.

### Changed

- **zbox is now zcore** everywhere the UI names the management component.

### Fixed

- **The zPod create dialog scrolls** on short viewports with a large profile: the topology
  diagram can be collapsed and the Create button is always reachable.
