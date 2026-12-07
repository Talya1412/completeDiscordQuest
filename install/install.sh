#!/usr/bin/env bash
# KornolQuest one-command installer for macOS and Linux.
#
# Downloads the latest KornolQuest release, drops the plugin into a
# Vencord or Equicord source checkout at src/userplugins/kornolquest,
# then builds the client and (for a fresh clone) injects it into Discord.
#
# Usage:
#   install.sh [--client vencord|equicord] [--dir PATH]
#              [--update] [--yes] [--uninstall]
#
# Environment overrides:
#   KORNOLQUEST_CLIENT_DIR  client checkout to use when --dir is not given
#   KORNOLQUEST_ZIP_URL     download the plugin zip from this URL instead
#   KORNOLQUEST_ZIP_FILE    use this local zip file instead of downloading
#
# No sudo is needed or used. Re-running the script is safe.

set -euo pipefail

REPO="Talya1412/completeDiscordQuest"
REPO_URL="https://github.com/${REPO}"
REPO_GIT="https://github.com/${REPO}.git"
ASSET_NAME="kornolquest.zip"
PLUGIN_NAME="kornolquest"

CLIENT="vencord"
CLIENT_DIR=""
DO_UPDATE=0
ASSUME_YES=0
DO_UNINSTALL=0
FRESH_CLONE=0

log()  { printf '%s\n' "$*"; }
step() { printf '\n==> %s\n' "$*"; }
warn() { printf 'Warning: %s\n' "$*" >&2; }
die()  { printf 'Error: %s\n' "$*" >&2; exit 1; }

usage() {
    cat <<'EOF'
KornolQuest installer

Options:
  --client vencord|equicord   Which client to install into (default: vencord)
  --dir PATH                  Path to an existing client source checkout
  --update                    Update the plugin only (checkout must exist)
  --yes                       Non-interactive, answer yes to all prompts
  --uninstall                 Remove the plugin folder from the checkout
  -h, --help                  Show this help

Environment:
  KORNOLQUEST_CLIENT_DIR      Client checkout path (when --dir is not given)
  KORNOLQUEST_ZIP_URL         Download the plugin zip from this URL
  KORNOLQUEST_ZIP_FILE        Use this local zip file instead of downloading
EOF
}

# ask "Question" -> returns 0 for yes. With --yes, or when stdin is not a
# terminal (curl | bash style), the answer defaults to yes.
ask() {
    if [ "$ASSUME_YES" -eq 1 ]; then return 0; fi
    if [ ! -t 0 ]; then return 0; fi
    printf '%s [Y/n] ' "$1"
    local reply
    read -r reply || return 0
    case "$reply" in
        ""|y|Y|yes|YES) return 0 ;;
        *) return 1 ;;
    esac
}

have() { command -v "$1" >/dev/null 2>&1; }

# ---------------------------------------------------------------- args

while [ $# -gt 0 ]; do
    case "$1" in
        --client)
            [ $# -ge 2 ] || die "--client needs a value (vencord or equicord)"
            CLIENT="$(printf '%s' "$2" | tr '[:upper:]' '[:lower:]')"
            shift 2 ;;
        --client=*)
            CLIENT="$(printf '%s' "${1#--client=}" | tr '[:upper:]' '[:lower:]')"
            shift ;;
        --dir)
            [ $# -ge 2 ] || die "--dir needs a path"
            CLIENT_DIR="$2"; shift 2 ;;
        --dir=*)
            CLIENT_DIR="${1#--dir=}"; shift ;;
        --update)    DO_UPDATE=1; shift ;;
        --yes)       ASSUME_YES=1; shift ;;
        --uninstall) DO_UNINSTALL=1; shift ;;
        -h|--help)   usage; exit 0 ;;
        *) die "Unknown option: $1 (try --help)" ;;
    esac
done

case "$CLIENT" in
    vencord)  CLIENT_REPO="https://github.com/Vendicated/Vencord.git"; CLIENT_LABEL="Vencord" ;;
    equicord) CLIENT_REPO="https://github.com/Equicord/Equicord.git";  CLIENT_LABEL="Equicord" ;;
    *) die "--client must be vencord or equicord" ;;
esac

# ------------------------------------------------------- checkout lookup

# A directory counts as a client checkout when it looks like the client
# source tree: a package.json plus a src folder.
is_checkout() {
    [ -n "$1" ] && [ -f "$1/package.json" ] && [ -d "$1/src" ]
}

find_checkout() {
    if [ -n "$CLIENT_DIR" ]; then
        if is_checkout "$CLIENT_DIR"; then printf '%s\n' "$CLIENT_DIR"; return 0; fi
        return 1
    fi
    if [ -n "${KORNOLQUEST_CLIENT_DIR:-}" ]; then
        if is_checkout "$KORNOLQUEST_CLIENT_DIR"; then
            printf '%s\n' "$KORNOLQUEST_CLIENT_DIR"; return 0
        fi
    fi
    local other="Equicord" other_lower="equicord"
    if [ "$CLIENT" = "equicord" ]; then other="Vencord"; other_lower="vencord"; fi
    local candidates=(
        "$HOME/$CLIENT_LABEL"
        "$HOME/$CLIENT"
        "$HOME/Applications/$CLIENT_LABEL"
        "$HOME/src/$CLIENT_LABEL"
        "$HOME/$other"
        "$HOME/$other_lower"
    )
    local c
    for c in "${candidates[@]}"; do
        if is_checkout "$c"; then printf '%s\n' "$c"; return 0; fi
    done
    return 1
}

# ------------------------------------------------------------ uninstall

if [ "$DO_UNINSTALL" -eq 1 ]; then
    TARGET_DIR="$(find_checkout || true)"
    [ -n "$TARGET_DIR" ] || die "No client checkout found. Pass --dir PATH so I know where to uninstall from."
    PLUGIN_DEST="$TARGET_DIR/src/userplugins/$PLUGIN_NAME"
    if [ -d "$PLUGIN_DEST" ]; then
        rm -rf "$PLUGIN_DEST"
        log "Removed $PLUGIN_DEST"
    else
        log "KornolQuest is not installed in $TARGET_DIR (nothing to remove)."
    fi
    log ""
    log "To finish the uninstall, rebuild and reinject the client:"
    log "  cd \"$TARGET_DIR\" && pnpm build && pnpm inject"
    exit 0
fi

# ---------------------------------------------------------- prerequisites

step "Checking prerequisites"

if ! have git; then
    die "git was not found. Install git first: https://git-scm.com/downloads"
fi

if ! have node; then
    die "Node.js was not found. Install Node.js 18 or newer: https://nodejs.org"
fi
NODE_MAJOR="$(node -v 2>/dev/null | sed -E 's/^v([0-9]+).*/\1/')"
case "$NODE_MAJOR" in
    ''|*[!0-9]*) die "Could not read the Node.js version (got: $(node -v 2>/dev/null))." ;;
esac
if [ "$NODE_MAJOR" -lt 18 ]; then
    die "Node.js 18 or newer is required (found v$NODE_MAJOR). Update Node.js: https://nodejs.org"
fi
log "Node.js $(node -v) OK"

if ! have pnpm; then
    warn "pnpm was not found."
    if have corepack; then
        if ask "Enable pnpm through corepack (ships with Node.js)?"; then
            corepack enable >/dev/null 2>&1 || true
            corepack prepare pnpm@latest --activate >/dev/null 2>&1 || true
            hash -r 2>/dev/null || true
        fi
    fi
    if ! have pnpm; then
        die "pnpm is required but was not found. Install it from https://pnpm.io/installation and run this script again."
    fi
fi
log "pnpm $(pnpm --version 2>/dev/null || echo '?') OK"

if ! have unzip && ! have python3; then
    die "Neither unzip nor python3 was found; one of them is needed to extract the plugin zip."
fi

# ------------------------------------------------------- find or clone

step "Locating the $CLIENT_LABEL checkout"

TARGET_DIR="$(find_checkout || true)"

if [ -z "$TARGET_DIR" ]; then
    if [ -n "$CLIENT_DIR" ]; then
        die "--dir $CLIENT_DIR does not look like a $CLIENT_LABEL source checkout (no package.json and src folder)."
    fi
    if [ "$DO_UPDATE" -eq 1 ]; then
        die "No client checkout found, so there is nothing to update. Run the installer without --update first."
    fi
    TARGET_DIR="$HOME/$CLIENT_LABEL"
    if ask "No $CLIENT_LABEL checkout found. Clone it into $TARGET_DIR now?"; then
        log "Cloning $CLIENT_LABEL (shallow) into $TARGET_DIR"
        git clone --depth 1 "$CLIENT_REPO" "$TARGET_DIR" \
            || die "git clone of $CLIENT_LABEL failed. Check your connection and try again."
        FRESH_CLONE=1
    else
        die "A client checkout is required. Clone $CLIENT_LABEL yourself, then re-run with --dir PATH."
    fi
fi
log "Using checkout: $TARGET_DIR"

PLUGIN_DEST="$TARGET_DIR/src/userplugins/$PLUGIN_NAME"
mkdir -p "$TARGET_DIR/src/userplugins"

# --------------------------------------------------------- get the plugin

WORK_DIR="$(mktemp -d "${TMPDIR:-/tmp}/kornolquest-install.XXXXXX")"
trap 'rm -rf "$WORK_DIR"' EXIT

ZIP_PATH="$WORK_DIR/$ASSET_NAME"
PLUGIN_SRC=""

fetch_plugin_zip() {
    # $1 = URL. Returns 0 on success.
    if have curl; then
        curl -fL --retry 2 -o "$ZIP_PATH" "$1"
    elif have wget; then
        wget -q -O "$ZIP_PATH" "$1"
    else
        warn "Neither curl nor wget was found for downloading."
        return 1
    fi
}

resolve_latest_zip_url() {
    # Print the download URL of the plugin zip from the latest release.
    local api="https://api.github.com/repos/${REPO}/releases/latest"
    local tag=""
    if have curl; then
        tag="$(curl -fsSL "$api" 2>/dev/null | sed -n 's/.*"tag_name"[[:space:]]*:[[:space:]]*"\([^"]*\)".*/\1/p' | head -n 1 || true)"
    elif have wget; then
        tag="$(wget -qO- "$api" 2>/dev/null | sed -n 's/.*"tag_name"[[:space:]]*:[[:space:]]*"\([^"]*\)".*/\1/p' | head -n 1 || true)"
    fi
    if [ -n "$tag" ]; then
        printf '%s/releases/download/%s/%s\n' "$REPO_URL" "$tag" "$ASSET_NAME"
    else
        # GitHub redirects /releases/latest/download/<asset> to the newest release.
        printf '%s/releases/latest/download/%s\n' "$REPO_URL" "$ASSET_NAME"
    fi
}

step "Getting the KornolQuest plugin"

if [ -n "${KORNOLQUEST_ZIP_FILE:-}" ]; then
    [ -f "$KORNOLQUEST_ZIP_FILE" ] || die "KORNOLQUEST_ZIP_FILE points at a missing file: $KORNOLQUEST_ZIP_FILE"
    cp "$KORNOLQUEST_ZIP_FILE" "$ZIP_PATH"
    log "Using local zip: $KORNOLQUEST_ZIP_FILE"
elif [ -n "${KORNOLQUEST_ZIP_URL:-}" ]; then
    log "Downloading $KORNOLQUEST_ZIP_URL"
    if ! fetch_plugin_zip "$KORNOLQUEST_ZIP_URL"; then
        warn "Zip download failed, falling back to a git clone of the repository."
        ZIP_PATH=""
    fi
else
    ZIP_URL="$(resolve_latest_zip_url)"
    log "Downloading the latest release: $ZIP_URL"
    if ! fetch_plugin_zip "$ZIP_URL"; then
        warn "Zip download failed, falling back to a git clone of the repository."
        ZIP_PATH=""
    fi
fi

if [ -n "$ZIP_PATH" ] && [ -f "$ZIP_PATH" ]; then
    EXTRACT_DIR="$WORK_DIR/extracted"
    mkdir -p "$EXTRACT_DIR"
    if have unzip; then
        unzip -q "$ZIP_PATH" -d "$EXTRACT_DIR" || die "The downloaded zip could not be extracted."
    else
        python3 -c 'import sys, zipfile; zipfile.ZipFile(sys.argv[1]).extractall(sys.argv[2])' \
            "$ZIP_PATH" "$EXTRACT_DIR" || die "The downloaded zip could not be extracted."
    fi
    if [ -f "$EXTRACT_DIR/$PLUGIN_NAME/index.tsx" ]; then
        PLUGIN_SRC="$EXTRACT_DIR/$PLUGIN_NAME"
    elif [ -f "$EXTRACT_DIR/index.tsx" ]; then
        PLUGIN_SRC="$EXTRACT_DIR"
    else
        die "The zip does not contain the KornolQuest plugin (no index.tsx found inside)."
    fi
else
    # Fallback: shallow clone of the plugin repository, copy the folder.
    CLONE_DIR="$WORK_DIR/repo"
    log "Cloning $REPO_GIT (shallow)"
    git clone --depth 1 "$REPO_GIT" "$CLONE_DIR" \
        || die "Both the zip download and the git clone fallback failed."
    [ -f "$CLONE_DIR/$PLUGIN_NAME/index.tsx" ] \
        || die "The cloned repository does not contain a $PLUGIN_NAME folder."
    PLUGIN_SRC="$CLONE_DIR/$PLUGIN_NAME"
fi

# ------------------------------------------------------------- install

step "Installing the plugin into $PLUGIN_DEST"

rm -rf "$PLUGIN_DEST"
mkdir -p "$PLUGIN_DEST"
cp -R "$PLUGIN_SRC"/. "$PLUGIN_DEST"/
# Updater backup files from a previous self update do not belong in a build.
find "$PLUGIN_DEST" -name '*.bak' -type f -delete 2>/dev/null || true

FILE_COUNT="$(find "$PLUGIN_DEST" -type f | wc -l | tr -d ' ')"
PLUGIN_VERSION=""
if [ -f "$PLUGIN_DEST/update.json" ]; then
    PLUGIN_VERSION="$(sed -n 's/.*"version"[[:space:]]*:[[:space:]]*"\([^"]*\)".*/\1/p' "$PLUGIN_DEST/update.json" | head -n 1 || true)"
fi
log "Installed $FILE_COUNT files${PLUGIN_VERSION:+ (KornolQuest v$PLUGIN_VERSION)}."

# --------------------------------------------------------------- build

step "Building $CLIENT_LABEL"

cd "$TARGET_DIR"
if [ ! -d node_modules ]; then
    log "Installing client dependencies (pnpm install --frozen-lockfile)"
    pnpm install --frozen-lockfile || pnpm install
fi

pnpm build

if [ "$FRESH_CLONE" -eq 1 ]; then
    step "Injecting into Discord"
    if pnpm inject; then
        log "Injected."
    else
        warn "The inject step did not complete. Inject manually when Discord is closed:"
        warn "  cd \"$TARGET_DIR\" && pnpm inject"
    fi
fi

# ------------------------------------------------------------- summary

cat <<EOF

KornolQuest is installed. Final checklist:
  1. Fully restart Discord (quit it, do not just close the window).
  2. Open Discord Settings, then Plugins.
  3. Enable ServerListAPI.
  4. Enable KornolQuest and open its settings to taste.
  5. Vesktop users: the plugin lives in this $CLIENT_LABEL checkout;
     follow the Vesktop notes in the KornolQuest README to point
     Vesktop at the same build.
  6. To update later, run this script again with --update.

Client mods may violate the Discord Terms of Service. Use at your own risk.
EOF
