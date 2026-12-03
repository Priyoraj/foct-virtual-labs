"""The Linux Lab's machine: a Linux administration server (Alpine 3.24, 32-bit x86, laid out like Red Hat Enterprise
Linux 5/6) that runs inside the browser, in the OS Lab's emulator (v86) and terminal (xterm.js).

Writes web/runtimes/linuxlab/linux/ (downloads are shared with the OS Lab's, in .downloads/oslab/):
  vmlinuz-virt   Alpine's kernel (GPL-2.0)
  initramfs.gz   makes the machine's disk on the first start, and mounts it (made here)
  fs.json, flat/ /usr of the machine, v86's 9p format: the browser fetches a file when Linux first reads it
                 (/usr/share/foct/template.tar.gz is everything outside /usr, unpacked onto the virtual disk)
  version.txt    browsers' saved machines match it
The machine's own files (init, /etc/rc.d, service, chkconfig, /etc) are in tools/linuxlab/guest.txt; rpm's database and
the packages on the machine's CD are written by tools/linuxlab/rpmfile.py.
tools/setup.py runs this as its "linuxlab" step, after "oslab"; on its own:  python -I tools/make_linuxlab.py
"""
import base64
import gzip
import hashlib
import io
import json
import posixpath
import re
import sys
import tarfile
import time
import urllib.request
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path[:0] = [str(HERE), str(HERE / "linuxlab")]
import make_oslab as base  # noqa: E402
import rpmfile  # noqa: E402

ROOT = HERE.parent
OUT = ROOT / "web" / "runtimes" / "linuxlab"
GUEST = HERE / "linuxlab" / "guest.txt"
log = base.log
DISK_MB, SWAP_MB = 2048, 256                                     # the machine's first disk (a file of written parts only)

PACKAGES = """alpine-baselayout alpine-baselayout-data busybox musl musl-utils bash coreutils findutils grep sed gawk diffutils
util-linux-misc agetty mount umount lsblk blkid losetup sfdisk cfdisk hexdump runuser util-linux-login shadow shadow-login sudo
procps-ng psmisc htop nano vim less file which man-pages mandoc acl attr e2fsprogs e2fsprogs-extra dosfstools parted mdadm lvm2
device-mapper quota-tools cronie at iproute2 net-tools iputils traceroute ethtool bind-tools wget rsync openssh-server
openssh-client-default nfs-utils rpcbind autofs iptables rpm kbd tcc tcc-libs tcc-libs-static tcc-dev musl-dev make strace tar cpio
gzip bzip2 xz zip unzip logrotate rsyslog kmod pciutils lsof bc ed ncurses-terminfo-base utmps tcpdump sysstat samba-server
samba-client samba-common-tools cifs-utils apache2 apache2-utils bind postfix mailx libgcc""".split()
GNOME = "gnome-shell-schemas gnome-app-list gnome-keyring-pam".split()            # (for "which packages have gnome in the name?")
CD = {"inetutils-ftp": "ftp", "vsftpd": "vsftpd", "inetutils-telnet": "telnet", "tree": "tree", "zsh": "zsh"}   # on the machine's CD
NOT_NEEDED = {"perl", "python3", "rpm-scripts", "initramfs-generator", "run-parts", "krb5-conf", "ncurses"}
# Packages from older Alpine releases: the last ones with ISC's DHCP, and with a minimum password age (chage -m)
OLDER = {"3.20": ("main", ("dhcp", "dhcp-server-vanilla", "dhclient", "dhcp-doc")), "3.23": ("community", ("shadow", "shadow-login", "shadow-doc"))}
WHEN = 1764547200                                                # 1 December 2025: the date on the machine's files
MAN = """bash coreutils findutils grep sed gawk diffutils util-linux procps-ng psmisc less file which shadow sudo acl attr e2fsprogs
dosfstools parted mdadm lvm2 quota-tools cronie at iproute2 net-tools iputils traceroute ethtool bind wget rsync openssh nfs-utils rpcbind
autofs iptables rpm strace tar cpio gzip bzip2 xz zip unzip logrotate rsyslog kmod pciutils lsof bc ed tcpdump sysstat samba apache2
postfix mailx vim nano mandoc make linux-pam kbd cifs-utils""".split()
LEAVE_OUT = re.compile(r"(boot|etc/apk|lib/apk|etc/init\.d|etc/conf\.d|etc/runlevels|etc/network|etc/periodic|etc/crontabs|etc/udhcpc|etc/profile\.d|"
                       r"etc/secfixes\.d|etc/busybox-paths\.d|etc/ssl1\.1|etc/local\.d|etc/bash|etc/apache2/original|usr/share/(doc|info|licenses|locale|i18n)|"
                       r"usr/share/vim/vim\d+/(lang|spell|tutor)|var/cache/apk|usr/lib/rpm/platform/(?!i386|i686|noarch)[^/]+)(/|$)|"
                       r"(sbin/apk|usr/lib/libapk[^/]*|lib/libapk[^/]*|etc/alpine-release|etc/inittab|etc/at\.allow|etc/securetty|etc/shells|"
                       r"etc/modules|etc/mtab|var/spool/mail|var/spool/cron/crontabs|usr/lib/python3[^/]*|usr/share/zoneinfo)$")
# Alpine's package -> the name rpm shows (Red Hat's name for the same program)
NAMES = {"shadow": "shadow-utils", "shadow-login": "shadow-utils", "util-linux-misc": "util-linux", "agetty": "util-linux", "mount": "util-linux",
         "umount": "util-linux", "lsblk": "util-linux", "blkid": "util-linux", "losetup": "util-linux", "sfdisk": "util-linux", "cfdisk": "util-linux",
         "hexdump": "util-linux", "runuser": "util-linux", "util-linux-login": "util-linux", "setarch": "util-linux", "procps-ng": "procps", "linux-pam": "pam",
         "apache2": "httpd", "apache2-utils": "httpd-tools", "quota-tools": "quota", "e2fsprogs-extra": "e2fsprogs", "bind-tools": "bind-utils",
         "openssh-client-common": "openssh-clients", "openssh-client-default": "openssh-clients", "openssh-keygen": "openssh",
         "openssh-server-common": "openssh-server", "samba-server": "samba", "samba-common-tools": "samba-common", "iproute2": "iproute", "iproute2-minimal": "iproute", "iproute2-ss": "iproute",
         "iproute2-tc": "iproute", "iputils-ping": "iputils", "iputils-arping": "iputils", "iputils-clockdiff": "iputils", "iputils-tracepath": "iputils",
         "mandoc": "man", "alpine-baselayout": "filesystem", "alpine-baselayout-data": "setup", "musl-utils": "musl", "coreutils-env": "coreutils",
         "coreutils-fmt": "coreutils", "coreutils-sha512sum": "coreutils", "busybox-binsh": "busybox", "inetutils-ftp": "ftp", "inetutils-telnet": "telnet"}
MODULES = ["9p", "9pnet_virtio", "ext4", "overlay"]               # with what they need, in the initramfs
DISK_MODULES = ["sd_mod"]                                        # these see the disks: loaded after the page's snapshot
MERGE = {"bin": "usr/bin", "sbin": "usr/sbin", "lib": "usr/lib"}   # /bin, /sbin and /lib are links into /usr
S_IFDIR, S_IFREG, S_IFLNK = 0o040000, 0o100000, 0o120000

USERS = """root:x:0:0:root:/root:/bin/bash
bin:x:1:1:bin:/bin:/sbin/nologin
daemon:x:2:2:daemon:/sbin:/sbin/nologin
adm:x:3:4:adm:/var/adm:/sbin/nologin
lp:x:4:7:lp:/var/spool/lpd:/sbin/nologin
sync:x:5:0:sync:/sbin:/bin/sync
shutdown:x:6:0:shutdown:/sbin:/sbin/shutdown
halt:x:7:0:halt:/sbin:/sbin/halt
mail:x:8:12:mail:/var/spool/mail:/sbin/nologin
uucp:x:10:14:uucp:/var/spool/uucp:/sbin/nologin
operator:x:11:0:operator:/root:/sbin/nologin
games:x:12:100:games:/usr/games:/sbin/nologin
ftp:x:14:50:FTP User:/var/ftp:/sbin/nologin
utmp:x:22:22:Login records:/:/sbin/nologin
named:x:25:25:Named:/var/named:/sbin/nologin
at:x:26:26:at jobs:/var/spool/atd:/sbin/nologin
rpcuser:x:29:29:RPC Service User:/var/lib/nfs:/sbin/nologin
rpc:x:32:32:Portmapper RPC user:/:/sbin/nologin
rpm:x:37:37::/var/lib/rpm:/sbin/nologin
apache:x:48:48:Apache:/var/www:/sbin/nologin
tcpdump:x:72:72::/:/sbin/nologin
sshd:x:74:74:Privilege-separated SSH:/var/empty/sshd:/sbin/nologin
dbus:x:81:81:System message bus:/:/sbin/nologin
postfix:x:89:89::/var/spool/postfix:/sbin/nologin
nobody:x:99:99:Nobody:/:/sbin/nologin
dhcpd:x:177:177:DHCP server:/:/sbin/nologin
nfsnobody:x:65534:65534:Anonymous NFS User:/var/lib/nfs:/sbin/nologin
"""
GROUPS = """root:x:0:root
bin:x:1:root,bin,daemon
daemon:x:2:root,bin,daemon
sys:x:3:root,bin,adm
adm:x:4:root,adm,daemon
tty:x:5:
disk:x:6:root
lp:x:7:daemon,lp
mem:x:8:
kmem:x:9:
wheel:x:10:root
cdrom:x:11:
mail:x:12:mail,postfix
uucp:x:14:uucp
man:x:15:
dialout:x:18:
floppy:x:19:
games:x:20:
slocate:x:21:
utmp:x:22:
named:x:25:
at:x:26:
rpcuser:x:29:
gopher:x:30:
rpc:x:32:
tape:x:33:
rpm:x:37:
dip:x:40:
apache:x:48:
ftp:x:50:
lock:x:54:
audio:x:63:
tcpdump:x:72:
sshd:x:74:
dbus:x:81:
postfix:x:89:
postdrop:x:90:
nobody:x:99:
users:x:100:
dhcpd:x:177:
nfsnobody:x:65534:
"""
UID = {line.split(":")[0]: int(line.split(":")[2]) for line in USERS.splitlines()}
GID = {line.split(":")[0]: int(line.split(":")[2]) for line in GROUPS.splitlines()}

# Service scripts: name, runlevels it starts in, start and stop order, program, command, pid file, rpm package, what it is
SERVICES = [
    ("rsyslog", "2345", 12, 88, "rsyslogd", "rsyslogd -i /var/run/rsyslogd.pid", "/var/run/rsyslogd.pid", "rsyslog",
     "Writes the system log files: /var/log/messages, secure, cron, maillog."),
    ("rpcbind", "2345", 13, 87, "rpcbind", "rpcbind -w", "", "rpcbind", "Tells RPC clients (NFS, for one) which port a service listens on."),
    ("nfslock", "-", 14, 86, "rpc.statd", "rpc.statd", "/var/run/rpc.statd.pid", "nfs-utils", "File locking over NFS."),
    ("mdmonitor", "-", 15, 85, "mdadm", "mdadm --monitor --scan -f --mail root --pid-file=/var/run/mdadm.pid", "/var/run/mdadm.pid", "mdadm", "Watches the software RAID arrays."),
    ("autofs", "-", 28, 72, "automount", "automount -p /var/run/automount.pid /etc/auto.master", "/var/run/automount.pid", "autofs", "Mounts filesystems when they are used (/etc/auto.master)."),
    ("sshd", "2345", 55, 25, "sshd", "/usr/sbin/sshd", "/var/run/sshd.pid", "openssh-server", "Secure remote login (ssh, scp, sftp)."),
    ("named", "-", 13, 87, "named", "named -u named -c /etc/named.conf", "/var/run/named/named.pid", "bind", "The DNS name server (BIND)."),
    ("httpd", "-", 85, 15, "httpd", "httpd -f /etc/httpd/conf/httpd.conf", "/var/run/httpd/httpd.pid", "httpd", "The Apache web server."),
    ("smb", "-", 91, 35, "smbd", "smbd -D", "/var/run/samba/smbd.pid", "samba", "Shares files with Windows computers (Samba)."),
    ("nmb", "-", 91, 35, "nmbd", "nmbd -D", "/var/run/samba/nmbd.pid", "samba", "NetBIOS names for Samba."),
    ("crond", "2345", 90, 60, "crond", "crond", "/var/run/crond.pid", "cronie", "Runs the programs users schedule with crontab."),
    ("atd", "345", 95, 5, "atd", "atd", "", "at", "Runs the commands scheduled with at."),
    ("vsftpd", "-", 60, 50, "vsftpd", "vsftpd /etc/vsftpd/vsftpd.conf -obackground=YES", "", "vsftpd", "The FTP server (Very Secure FTP Daemon)."),
    ("dhcpd", "-", 65, 35, "dhcpd", "dhcpd -q -cf /etc/dhcp/dhcpd.conf -lf /var/lib/dhcpd/dhcpd.leases -pf /var/run/dhcpd.pid $DHCPDARGS", "/var/run/dhcpd.pid", "dhcp",
     "Gives the other computers on the network their addresses (DHCP)."),
]
SERVICE = r"""#!/bin/bash
#
# {name:<13} {about}
#
# chkconfig: {levels} {start:02d} {stop:02d}
# description: {about}
# processname: {prog}
. /etc/rc.d/init.d/functions
[ -f /etc/sysconfig/{name} ] && . /etc/sysconfig/{name}
prog={prog}
lockfile=/var/lock/subsys/{name}
start() {{
    {before}
    if status {pid}$prog >/dev/null; then return 0; fi
    echo -n "Starting $prog: "
    daemon {command}
    rc=$?
    echo
    [ $rc = 0 ] && touch $lockfile
    return $rc
}}
stop() {{
    echo -n "Stopping $prog: "
    killproc {pid}$prog
    rc=$?
    echo
    [ $rc = 0 ] && rm -f $lockfile
    return $rc
}}
case "$1" in
    start) start ;;
    stop) stop ;;
    restart) stop; start ;;
    reload) echo -n "Reloading $prog: "; killproc {pid}$prog -HUP; rc=$?; echo; exit $rc ;;
    condrestart|try-restart) if [ -f $lockfile ]; then stop; start; fi ;;
    status) status {pid}$prog ;;
    *) echo "Usage: $0 {{start|stop|status|restart|reload|condrestart}}"; exit 2 ;;
esac
"""
BEFORE = {"rpcbind": "mkdir -p /run/rpcbind", "named": "mkdir -p /var/run/named && chown named:named /var/run/named", "smb": "mkdir -p /var/run/samba /var/log/samba",
          "nmb": "mkdir -p /var/run/samba /var/log/samba", "httpd": "mkdir -p /var/run/httpd", "sshd": "mkdir -p /var/empty/sshd",
          "autofs": "modprobe -q autofs4; mkdir -p /var/run", "nfslock": "mkdir -p /var/lib/nfs/sm /var/lib/nfs/sm.bak",
          "dhcpd": "touch /var/lib/dhcpd/dhcpd.leases", "vsftpd": "[ -d /var/ftp ] || mkdir -p /var/ftp/pub"}
POSTFIX = r"""#!/bin/bash
#
# postfix       The Postfix mail server
#
# chkconfig: - 80 30
# description: Postfix delivers mail, on this machine and to others.
. /etc/rc.d/init.d/functions
start() { newaliases 2>/dev/null; action "Starting postfix: " postfix start && touch /var/lock/subsys/postfix; }
stop() { action "Shutting down postfix: " postfix stop; rm -f /var/lock/subsys/postfix; }
case "$1" in
    start) start ;;
    stop) stop ;;
    restart) stop; start ;;
    reload) action "Reloading postfix: " postfix reload ;;
    status) if postfix status >/dev/null 2>&1; then echo "master (pid $(tr -d ' ' < /var/spool/postfix/pid/master.pid)) is running..."; else echo "master is stopped"; exit 3; fi ;;
    *) echo "Usage: $0 {start|stop|restart|reload|status}"; exit 2 ;;
esac
"""
VSFTPD_CONF = """# vsftpd's settings (man vsftpd.conf). A line starting with # is a comment: remove the # to use the setting.
# Let people log in without an account (as "anonymous" or "ftp")? They see /var/ftp.
anonymous_enable=YES
# Let this machine's users log in?
local_enable=YES
# Allow commands that change files (STOR, DELE, MKD ...)?
write_enable=YES
local_umask=022
# Let anonymous users upload files? (write_enable must be on, and the directory must be writable by the user ftp)
#anon_upload_enable=YES
# Let anonymous users make new directories?
#anon_mkdir_write_enable=YES
dirmessage_enable=YES
# Log uploads and downloads in /var/log/xferlog
xferlog_enable=YES
xferlog_file=/var/log/xferlog
connect_from_port_20=YES
#ftpd_banner=Welcome to our FTP service.
# Keep local users inside their home directories?
#chroot_local_user=YES
listen=YES
pam_service_name=vsftpd
# The users in /etc/vsftpd/user_list are refused (userlist_deny=YES, the default) or the only ones allowed (NO)
userlist_enable=YES
userlist_file=/etc/vsftpd/user_list
seccomp_sandbox=NO
"""
VSFTPD_PAM = """auth        required      pam_listfile.so item=user sense=deny file=/etc/vsftpd/ftpusers onerr=succeed
auth        required      pam_shells.so
auth        include       system-auth
account     include       system-auth
session     include       system-auth
"""
FTP_USERS = "root bin daemon adm lp sync shutdown halt mail uucp operator games nobody".split()
DHCPD_CONF = """# The DHCP server's settings (man dhcpd.conf). An example is in /usr/share/doc/dhcp-4.4.3/dhcpd.conf.sample
"""
DHCPD_SAMPLE = """# An example for /etc/dhcp/dhcpd.conf: change the numbers to your network's.
ddns-update-style none;
authoritative;

subnet 10.10.10.0 netmask 255.255.255.0 {
    option routers              10.10.10.254;
    option subnet-mask          255.255.255.0;
    option domain-name          "example.org";
    option domain-name-servers  10.10.10.2;
    range 10.10.10.50 10.10.10.99;
    default-lease-time 21600;
    max-lease-time 43200;

    # a fixed address for one computer
    # host printer {
    #     hardware ethernet 00:16:3e:aa:bb:cc;
    #     fixed-address 10.10.10.20;
    # }
}
"""

INIT = r"""#!/bin/sh
# FoCT Linux Lab: load the drivers, make the machine's disk if it is new, mount it with /usr over it, and start init.
bb=/bin/busybox
$bb mount -t devtmpfs devtmpfs /dev
$bb mount -t proc proc /proc
$bb mount -t sysfs sysfs /sys
load() { for m in "$@"; do $bb insmod /lib/modules/$m.ko || echo "initramfs: could not load $m"; done; }
load __MODULES__
stop() { echo "initramfs: $1" ; printf 'FOCT-FAILED %s\n' "$1" > /dev/ttyS0; exec $bb sh; }
$bb mount -t 9p -o ro,trans=virtio,version=9p2000.L,cache=loose host9p /lower || stop "the system files did not mount"
# Nothing has read the disks yet: here the page keeps a snapshot it can start any machine from. Then it sends the time
# and some random numbers.
exec 4<>/dev/ttyS0                                             # (open before the page is told, or its answer is lost)
$bb stty -echo <&4
printf 'FOCT-GO\n' >&4
read -r now seed <&4
exec 4>&-
[ -n "$now" ] && $bb date -s "@$now" >/dev/null
[ -n "$seed" ] && echo "$seed" > /dev/urandom
load __DISK__
i=0
while [ ! -b /dev/sda ] && [ $i -lt 100 ]; do $bb usleep 50000; i=$((i+1)); done
[ -b /dev/sda ] || stop "there is no disk"
if [ ! -b /dev/sda1 ]; then
    echo "Making the disk of a new machine ..."
    $bb dd if=/mbr.bin of=/dev/sda bs=512 count=1 2>/dev/null
    $bb blockdev --rereadpt /dev/sda
    i=0
    while [ ! -b /dev/sda2 ] && [ $i -lt 100 ]; do $bb usleep 50000; i=$((i+1)); done
    $bb mount --bind /dev /lower/dev
    $bb chroot /lower /usr/sbin/mke2fs -q -F -t ext4 -L / -m 1 -J size=8 -O ^metadata_csum,^64bit,^orphan_file -E lazy_itable_init=1,lazy_journal_init=1,nodiscard /dev/sda1 || stop "the disk could not be formatted"
    $bb mkswap /dev/sda2 >/dev/null
    $bb umount /lower/dev
    new=1
fi
$bb mount -t ext4 -o noatime,noinit_itable /dev/sda1 /newroot || stop "the disk did not mount"
if [ ! -e /newroot/etc/passwd ]; then
    $bb tar -xzpf /lower/usr/share/foct/template.tar.gz -C /newroot || stop "the disk could not be filled"
fi
$bb mkdir -p /newroot/var/lib/foct/usr /newroot/var/lib/foct/work
$bb mount -t overlay -o lowerdir=/lower/usr,upperdir=/newroot/var/lib/foct/usr,workdir=/newroot/var/lib/foct/work overlay /newroot/usr || stop "/usr did not mount"
$bb umount -l /lower
[ -n "$new" ] && $bb sync
$bb mount --move /dev /newroot/dev
$bb mount --move /proc /newroot/proc
$bb mount --move /sys /newroot/sys
# setsid: init gets a process group of its own (the kernel starts it in group 0, which autofs, for one, refuses)
exec $bb switch_root /newroot /usr/bin/setsid /sbin/init
"""


def version():
    """What the build is made from: setup rebuilds the Linux Lab when this changes."""
    recipe = repr((base.MINIROOTFS, DISK_MB, SWAP_MB, PACKAGES, GNOME, sorted(CD.items()), sorted(NOT_NEEDED), MAN, LEAVE_OUT.pattern, sorted(NAMES.items()), MODULES, DISK_MODULES,
                   USERS, GROUPS, SERVICES, SERVICE, sorted(BEFORE.items()), POSTFIX, VSFTPD_CONF, VSFTPD_PAM, DHCPD_CONF, DHCPD_SAMPLE, INIT))
    h = hashlib.sha256(recipe.encode())
    for p in (GUEST, HERE / "linuxlab" / "rpmfile.py", Path(__file__)):
        h.update(p.read_bytes().replace(b"\r\n", b"\n"))
    return "alpine-3.24.4-" + h.hexdigest()[:12]


# ---------------------------------------------------------------- packages
def resolve(pkgs, wanted):
    """Like make_oslab's, without the packages only building or scripting needs."""
    by_name = {p["P"]: p for p in pkgs}
    provides = {}
    for p in pkgs:
        for tok in p.get("p", "").split():
            provides.setdefault(re.split(r"[<>=~]", tok)[0], p)
    chosen, todo = {}, list(wanted)
    while todo:
        tok = todo.pop()
        name = re.split(r"[<>=~]", tok)[0]
        if tok.startswith("!") or name in NOT_NEEDED:
            continue
        p = by_name.get(name) or provides.get(name)
        if not p:
            if tok in wanted:
                log(f"  (no package {tok} in this Alpine release; left out)")
                continue
            sys.exit(f"no package provides {tok}")
        if p["P"] in chosen or p["P"] in NOT_NEEDED:
            continue
        chosen[p["P"]] = p
        todo.extend(p.get("D", "").split())
    return chosen


def older_packages():
    out = {}
    for release, (repo, names) in OLDER.items():
        raw = base.fetch(f"https://dl-cdn.alpinelinux.org/alpine/v{release}/{repo}/x86/APKINDEX.tar.gz", f"alpine-{release}/APKINDEX-{repo}.tar.gz")
        with tarfile.open(fileobj=io.BytesIO(raw)) as t:
            text = t.extractfile("APKINDEX").read().decode()
        for block in text.split("\n\n"):
            rec = dict((line[0], line[2:]) for line in block.splitlines() if len(line) > 2 and line[1] == ":")
            if rec.get("P") in names:
                out[rec["P"]] = dict(rec, repo=repo, release=release)
    return out


def apk(p):
    """A package's files, checked against the index (make_oslab's apk, for older releases too)."""
    if "release" not in p:
        return base.apk(p)
    data = base.fetch(f"https://dl-cdn.alpinelinux.org/alpine/v{p['release']}/{p['repo']}/x86/{p['P']}-{p['V']}.apk",
                      f"alpine-{p['release']}/{p['repo']}/{p['P']}-{p['V']}.apk")
    parts = base.gzip_members(data)
    control = next(m for m in parts[:-1] if ".PKGINFO" in tarfile.open(fileobj=io.BytesIO(gzip.decompress(m))).getnames())
    if "Q1" + base64.b64encode(hashlib.sha1(control).digest()).decode() != p.get("C"):
        sys.exit(f"{p['P']}: does not match the package index")
    want = re.search(r"^datahash = ([0-9a-f]+)$", gzip.decompress(control).decode("utf-8", "replace"), re.M)
    if want and hashlib.sha256(parts[-1]).hexdigest() != want.group(1):
        sys.exit(f"{p['P']}: data does not match its control part")
    return tarfile.open(fileobj=io.BytesIO(gzip.decompress(parts[-1])))


# ---------------------------------------------------------------- the machine's files
def merged(path):
    """The path of a file with /bin, /sbin and /lib inside /usr."""
    first, _, rest = path.strip("/").partition("/")
    return (MERGE[first] + ("/" + rest if rest else "")) if first in MERGE else path.strip("/")


class Files:
    """Every file of the machine: path -> {t, mode, user, group, mtime, data | target, pkg}."""

    def __init__(self):
        self.at = {}
        self.dirs = {}                       # directories the packages list -> the packages

    def put(self, path, pkg, node):
        node = dict(node, named=path.strip("/"))                 # (the path the package lists: /sbin/ifup, not /usr/sbin/ifup)
        path = merged(path)
        if not path:
            return
        old = self.at.get(path)
        if node["t"] == "d" and old and old["t"] in "dl":
            if old["t"] == "d":
                old.update(mode=node["mode"], user=node["user"], group=node["group"])
                self.dirs.setdefault(path, set()).add(pkg)
            return
        if node["t"] == "d":
            self.dirs.setdefault(path, set()).add(pkg)
        self.at[path] = dict(node, pkg=pkg)

    def file(self, path, data, pkg, mode=0o644, user="root", group="root", mtime=WHEN):
        self.put(path, pkg, {"t": "f", "mode": mode, "user": user, "group": group, "mtime": mtime, "data": data})

    def dir(self, path, pkg="filesystem", mode=0o755, user="root", group="root"):
        self.put(path, pkg, {"t": "d", "mode": mode, "user": user, "group": group, "mtime": WHEN})

    def link(self, path, target, pkg="filesystem"):
        self.put(path, pkg, {"t": "l", "mode": 0o777, "user": "root", "group": "root", "mtime": WHEN, "target": target})

    def add_tar(self, t, pkg, skip=lambda n: False):
        for m in t.getmembers():
            name = m.name[2:] if m.name.startswith("./") else m.name
            if not name or name == "." or (name.startswith(".") and "/" not in name) or skip(name):
                continue
            user = m.uname if m.uname in UID else "root"
            group = m.gname if m.gname in GID else "root"
            node = {"mode": m.mode & 0o7777, "user": user, "group": group, "mtime": int(m.mtime) or WHEN}
            if m.isdir():
                self.put(name, pkg, dict(node, t="d"))
            elif m.issym():
                target = m.linkname
                where = posixpath.normpath(posixpath.join("/", posixpath.dirname(name), target)).strip("/")
                new = merged(where)
                if new == merged(name):                          # /usr/bin/x -> /bin/x: the same file now
                    continue
                if new != where or merged(name) != name:
                    target = posixpath.relpath("/" + new, "/" + posixpath.dirname(merged(name)))
                self.put(name, pkg, dict(node, t="l", mode=0o777, target=target))
            elif m.isfile() or m.islnk():
                self.put(name, pkg, dict(node, t="f", data=t.extractfile(m).read()))


def guest_parts():
    text = GUEST.read_text(encoding="utf-8").replace("\r\n", "\n")
    for part in re.split(r"(?m)^(?=### /\S+ \d+ \S+$)", text)[1:]:
        first, _, body = part.partition("\n")
        _, path, mode, pkg = first.split()
        yield path, int(mode, 8), pkg, body


def service_script(s):
    name, levels, start, stop, prog, command, pid, _, about = s
    return SERVICE.format(name=name, levels=levels, start=start, stop=stop, prog=prog, command=command, about=about,
                          pid=f"-p {pid} " if pid else "", before=BEFORE.get(name, ":")).encode()


def rc_links(scripts):
    """name -> (levels, start, stop) from the "# chkconfig:" lines -> the links of /etc/rc.d/rc0.d ... rc6.d"""
    for name, text in scripts.items():
        m = re.search(r"^# chkconfig: (\S+) (\d+) (\d+)", text, re.M)
        levels = "" if m.group(1) == "-" else m.group(1)
        for level in "0123456":
            on = level in levels
            yield f"etc/rc.d/rc{level}.d/{'S' + m.group(2) if on else 'K' + m.group(3)}{name}", f"../init.d/{name}"


def collect(chosen, docs, kernel, older):
    files = Files()
    mini = base.fetch(f"{base.ALPINE}/{base.MINIROOTFS[0]}", "alpine-3.24/" + base.MINIROOTFS[0].split("/")[-1], base.MINIROOTFS[1])
    with tarfile.open(fileobj=io.BytesIO(mini)) as t:
        files.add_tar(t, "filesystem", LEAVE_OUT.match)
    order = sorted(chosen, key=lambda n: (n not in ("busybox", "shadow-login"), n))        # util-linux-login's su and login win
    for name in order:
        if name in CD:
            continue
        with apk(chosen[name]) as t:
            files.add_tar(t, NAMES.get(name, name), lambda n: LEAVE_OUT.match(n) or (name == "util-linux-login" and n == "usr/bin/newgrp"))
    for name, p in docs.items():
        with apk(p) as t:
            files.add_tar(t, NAMES.get(p["of"], p["of"]), lambda n: not re.match(r"usr/share/man(/man[1-8](/|$)|$)|usr$|usr/share$", n))
    with apk(older["dhclient"]) as t:
        files.add_tar(t, "dhclient", LEAVE_OUT.match)
    with apk(kernel) as t:
        files.add_tar(t, "kernel", lambda n: not n.startswith("lib/modules/"))
    return files


def adjust(files, tz):
    """Make it the Red Hat style machine: accounts, services, links, RPM's settings, configuration files."""
    at = files.at
    for p in ("usr/sbin/unix_chkpwd", ):
        at[p].update(mode=0o4755, group="root")
    # /etc, our own
    files.file("etc/passwd", USERS.encode(), "setup")
    files.file("etc/group", GROUPS.encode(), "setup")
    files.file("etc/shadow", "".join(f"{u}:{'' if u == 'root' else '*'}:20000:0:99999:7:::\n" for u in UID).encode(), "-", 0o400)
    files.file("etc/gshadow", "".join(f"{g}:::{line.split(':')[3]}\n" for g, line in zip(GID, GROUPS.splitlines())).encode(), "-", 0o400)
    for path, mode, pkg, body in guest_parts():
        files.file(path, body.encode(), pkg, mode)
    files.dir("usr/share/empty")
    for p in ("auto.master", "auto.misc"):
        files.link("etc/autofs/" + p, "../" + p, "autofs")
    for p in ("etc/securetty", "etc/at.deny", "etc/cron.deny", "etc/motd"):
        if p not in at:
            files.file(p, b"", "setup")
    files.link("etc/mtab", "/proc/mounts", "setup")
    files.link("etc/sysconfig/selinux", "../selinux/config", "selinux-policy")
    files.file("etc/localtime", tz, "tzdata")
    files.file("usr/share/zoneinfo/Asia/Kolkata", tz, "tzdata")
    for d in ("cron.hourly", "cron.daily", "cron.weekly", "cron.monthly", "cron.d", "sysconfig/network-scripts", "opt", "profile.d", "skel", "samba"):
        files.dir("etc/" + d, "crontabs" if d.startswith("cron") else "initscripts" if d.startswith("sysconfig") else "filesystem")
    # services
    scripts = {}
    for s in SERVICES:
        if s[7] not in ("vsftpd", "dhcp"):
            scripts[s[0]] = service_script(s).decode()
            files.file(f"etc/rc.d/init.d/{s[0]}", scripts[s[0]].encode(), s[7], 0o755)
    scripts["postfix"] = POSTFIX
    files.file("etc/rc.d/init.d/postfix", POSTFIX.encode(), "postfix", 0o755)
    for path in list(at):
        if path.startswith("etc/rc.d/init.d/") and at[path]["t"] == "f" and b"# chkconfig:" in at[path]["data"]:
            scripts[path.rsplit("/", 1)[1]] = at[path]["data"].decode()
    for level in "0123456":
        files.dir(f"etc/rc.d/rc{level}.d", "chkconfig")
        files.link(f"etc/rc{level}.d", f"rc.d/rc{level}.d", "chkconfig")
    for path, target in rc_links(scripts):
        files.link(path, target, "-")
    for level in "2345":
        files.link(f"etc/rc.d/rc{level}.d/S99local", "../rc.local", "initscripts")
    files.link("etc/init.d", "rc.d/init.d", "chkconfig")
    files.link("etc/rc.d/init.d/portmap", "rpcbind", "rpcbind")               # Red Hat Enterprise Linux 5's name for it
    for n in ("rc", "rc.local", "rc.sysinit"):
        files.link(f"etc/{n}", f"rc.d/{n}", "initscripts")
    # commands under their usual names
    for name, target, pkg in (("usr/bin/vi", "vim", "vim"), ("usr/bin/cc", "gcc", "gcc"), ("usr/sbin/adduser", "useradd", "shadow-utils"),
                              ("usr/lib/sendmail", "../sbin/sendmail", "postfix"), ("etc/crontabs", "../var/spool/cron", "cronie"),
                              ("usr/lib/i386-linux-gnu", ".", "tcc")):           # (where tcc looks for crt1.o)
        files.link(name, target, pkg)
    for gone in ("usr/sbin/addgroup", "usr/sbin/delgroup", "usr/sbin/deluser", "usr/bin/adduser", "usr/sbin/setup-utmp", "usr/bin/linux32"):
        at.pop(gone, None)
    # rpm
    files.file("etc/rpm/macros", b"%_dbpath /var/lib/rpm\n%_pkgverify_level digest\n%_vendor foct\n", "rpm")
    files.file("etc/redhat-release", b"FoCT Linux Lab (Alpine Linux 3.24, laid out like Red Hat Enterprise Linux 5/6)\n", "foct-lab")
    # Apache's files where Red Hat keeps them
    for path in [p for p in at if p.startswith("etc/apache2/")]:
        node = at.pop(path)
        rest = path[len("etc/apache2/"):]
        new = "etc/httpd/" + (rest if rest.startswith("conf.d") else "conf/" + rest)
        if node["t"] == "f" and rest.endswith(".conf"):
            text = node["data"].decode()
            for a, b in (("/etc/apache2/mime.types", "/etc/httpd/conf/mime.types"), ("/etc/apache2/magic", "/etc/httpd/conf/magic"), ("/etc/apache2/", "/etc/httpd/"),
                         ("/var/www/localhost/htdocs", "/var/www/html"), ("/var/www/localhost/cgi-bin", "/var/www/cgi-bin"), ("ServerRoot /var/www", 'ServerRoot "/etc/httpd"'),
                         ("/run/apache2/", "/var/run/httpd/"), ("/var/log/apache2", "/var/log/httpd")):
                text = text.replace(a, b)
            if rest == "httpd.conf":
                text = re.sub(r"(?m)^#?ServerName .*$", "ServerName station1.example.com:80", text)
            node["data"] = text.encode()
        files.put(new, "httpd", node)
    for path in [p for p in at if p.startswith(("var/www/", "var/log/apache2", "etc/apache2", "run/apache2"))]:
        at.pop(path)
    for path, target in (("etc/httpd/modules", "../../usr/lib/apache2"), ("etc/httpd/logs", "../../var/log/httpd"), ("etc/httpd/run", "../../var/run/httpd"),
                         ("etc/apache2", "httpd/conf")):
        files.link(path, target, "httpd")
    for d in ("var/www/html", "var/www/cgi-bin"):
        files.dir(d, "httpd")
    files.dir("var/log/httpd", "httpd", 0o700)
    # BIND's, too
    for path in [p for p in at if p.startswith(("var/bind", "etc/bind", "var/run/named"))]:
        at.pop(path)
    files.dir("var/named", "bind", 0o770, "root", "named")
    at["etc/named.conf"].update(group="named")
    # directories
    for d, mode, user, group in (("var/spool/mail", 0o775, "root", "mail"), ("var/spool/cron", 0o700, "root", "root"), ("var/empty/sshd", 0o711, "root", "root"),
                                 ("var/log/wtmpd", 0o2755, "utmp", "utmp"), ("var/log/btmpd", 0o2755, "utmp", "utmp"), ("var/lib/dhclient", 0o755, "root", "root"),
                                 ("var/tmp", 0o1777, "root", "root"), ("var/lock", 0, "", ""), ("var/lib/nfs/rpc_pipefs", 0o755, "root", "root"),
                                 ("var/lib/nfs/v4recovery", 0o755, "root", "root"), ("var/lib/rpm", 0o755, "root", "root"), ("var/log/samba", 0o700, "root", "root"),
                                 ("var/cache/samba", 0o755, "root", "root"), ("var/log/sa", 0o755, "root", "root"), ("misc", 0o755, "root", "root"),
                                 ("media/cdrom", 0o755, "root", "root"), ("boot", 0o755, "root", "root"), ("selinux", 0o755, "root", "root"),
                                 ("etc/lvm/archive", 0o700, "root", "root"), ("etc/lvm/backup", 0o700, "root", "root"), ("var/adm", 0o755, "root", "root"),
                                 ("root/.cache", 0o700, "root", "root"), ("etc/skel/.cache", 0o700, "root", "root")):
        if mode:
            files.dir(d, "filesystem", mode, user, group)
    for p in ("media/usb", "media/floppy"):
        at.pop(p, None)
    for p in ("var/log/messages", "var/log/secure", "var/log/cron", "var/log/maillog", "var/log/lastlog"):
        files.file(p, b"", "-", 0o600 if p != "var/log/lastlog" else 0o644)
    files.file("var/spool/atd/.SEQ", b"0\n", "-", 0o600, "at", "at")
    files.link("var/log/wtmp", "wtmpd/wtmp", "-")
    files.link("var/log/btmp", "btmpd/btmp", "-")
    files.link("var/mail", "spool/mail", "filesystem")
    files.file("var/spool/mail/root", b"", "-", 0o600, "root", "mail")
    at["etc/aliases"].update(pkg="postfix")
    for p in ("etc/postfix/main.cf", ):
        text = at[p]["data"].decode()
        text += "\n# FoCT Linux Lab\ninet_interfaces = all\ninet_protocols = ipv4\nmyhostname = station1.example.com\nmydomain = example.com\n" \
                "mydestination = $myhostname, localhost.$mydomain, localhost, $mydomain\nmail_spool_directory = /var/spool/mail\nalias_maps = lmdb:/etc/aliases\nalias_database = lmdb:/etc/aliases\n"
        at[p]["data"] = text.encode()


# ---------------------------------------------------------------- rpm: the database and the CD's packages
def rpm_entry(path, node):
    """A file as rpm lists it (under the path the package gives it)."""
    e = {"path": "/" + node["named"], "mtime": node["mtime"], "user": node["user"], "group": node["group"]}
    if node["t"] == "d":
        return dict(e, mode=S_IFDIR | node["mode"], size=4096)
    if node["t"] == "l":
        return dict(e, mode=S_IFLNK | 0o777, size=len(node["target"]), link=node["target"])
    return dict(e, mode=S_IFREG | node["mode"], size=len(node["data"]), data=node["data"], config=path.startswith("etc/") and not path.startswith("etc/rc.d/init.d/"),
                doc=path.startswith(("usr/share/man/", "usr/share/doc/")))


def split_version(v):
    m = re.match(r"(.+)-r(\d+)$", v)
    return (m.group(1), m.group(2) + ".foct") if m else (v, "1.foct")


ABOUT = {"initscripts": "The system start-up scripts, /etc/inittab and the network scripts", "SysVinit": "init, which starts and stops the system, and the runlevel commands",
         "chkconfig": "Which services start in which runlevels", "mingetty": "The login terminals", "setup": "A set of system configuration and setup files",
         "rootfiles": "The basic files of root's home directory", "passwd": "Settings of the password commands", "crontabs": "The root crontab files",
         "foct-lab": "The FoCT Linux Lab's own helpers", "libselinux-utils": "SELinux mode commands (practice stand-ins)", "policycoreutils": "SELinux status command (practice stand-in)",
         "selinux-policy": "SELinux configuration file", "filesystem": "The basic directory layout", "kernel": "The Linux kernel's modules", "dhclient": "The ISC DHCP client",
         "tzdata": "Time zone data", "gcc": "The C compiler command (tcc)", "ftp": "The standard FTP client", "vsftpd": "Very Secure FTP Daemon",
         "dhcp": "ISC's DHCP server", "telnet": "The telnet client", "tree": "Shows directories as a tree"}
GROUP = {"httpd": "System Environment/Daemons", "vsftpd": "System Environment/Daemons", "dhcp": "System Environment/Daemons", "bind": "System Environment/Daemons",
         "samba": "System Environment/Daemons", "nfs-utils": "System Environment/Daemons", "openssh-server": "System Environment/Daemons", "ftp": "Applications/Internet",
         "telnet": "Applications/Internet", "gcc": "Development/Languages", "tcc": "Development/Languages"}


def package(name, rec, entries, arch="i386"):
    ver, rel = split_version(rec["V"]) if rec else ("1.0", "1.foct")
    return {"name": name, "version": ver, "release": rel, "arch": arch if rec else "noarch", "summary": ABOUT.get(name) or (rec or {}).get("T") or name,
            "description": (rec or {}).get("T") or ABOUT.get(name) or name, "license": (rec or {}).get("L") or "MIT", "url": (rec or {}).get("U") or "",
            "group": GROUP.get(name, "System Environment/Base"), "vendor": "FoCT Virtual Labs", "buildtime": int((rec or {}).get("t") or 1764547200),
            "files": entries}


def rpm_database(files, chosen, kernel, older):
    owned = {}
    for path, node in files.at.items():
        if node["pkg"] == "-" or (node["t"] == "d" and len(files.dirs.get(path, ())) > 1 and node["pkg"] != "filesystem"):
            continue
        owned.setdefault(node["pkg"], []).append(rpm_entry(path, node))
    records = {}
    for n, p in chosen.items():
        rn = NAMES.get(n, n)
        if n in CD:
            continue
        if rn not in records or n == rn or int(p["I"]) > int(records[rn]["I"]):
            records[rn] = p
    records.update(kernel=kernel, dhclient=older["dhclient"])
    for n in GNOME:
        if n in chosen:
            owned.setdefault(n, [])
    path = base.DL / "linuxlab-rpmdb.sqlite"
    db = rpmfile.Database(path, WHEN)
    for name in sorted(owned):
        db.add(package(name, records.get(name), owned[name]))
    db.close()
    data = path.read_bytes()
    path.unlink()
    log(f"  rpm database: {len(owned)} packages, {sum(map(len, owned.values()))} files, {len(data) >> 10} KB")
    return data


def cd_packages(chosen, older):
    out = {}

    def build(name, rec, tars, extra=(), strip=r"$^", post="", preun=""):
        f = Files()
        for t in tars:
            f.add_tar(t, name, lambda n: re.match(strip, n))
        for path, data, mode in extra:
            f.file(path, data, name, mode)
        entries = [rpm_entry(p, n) for p, n in f.at.items() if n["t"] != "d" or p.startswith(("etc/vsftpd", "var/ftp", "etc/dhcp", "var/lib/dhcpd", "usr/share/doc/"))]
        p = package(name, rec, entries)
        if post:
            p["post"] = post
        if preun:
            p["preun"] = preun
        out[f"{name}-{p['version']}-{p['release']}.{p['arch']}.rpm"] = rpmfile.package(p)

    script = {s[0]: service_script(s) for s in SERVICES}
    plain = r"(usr/share/(doc|info|licenses)|var|etc/(init\.d|conf\.d))(/|$)"
    for alpine, name in CD.items():
        if name == "vsftpd" or alpine not in chosen:
            continue
        build(name, chosen[alpine], [apk(chosen[alpine])], strip=plain)
    f = [("etc/vsftpd/vsftpd.conf", VSFTPD_CONF.encode(), 0o600), ("etc/vsftpd/ftpusers", ("# Users that may not log in through FTP\n" + "\n".join(FTP_USERS) + "\n").encode(), 0o600),
         ("etc/vsftpd/user_list", ("# The users vsftpd refuses (userlist_deny=YES) or the only ones it lets in (userlist_deny=NO)\n" + "\n".join(FTP_USERS) + "\n").encode(), 0o600),
         ("etc/pam.d/vsftpd", VSFTPD_PAM.encode(), 0o644), ("etc/rc.d/init.d/vsftpd", script["vsftpd"], 0o755)]
    build("vsftpd", chosen["vsftpd"], [apk(chosen["vsftpd"])], f, r"(usr/share/(doc|info|licenses)|var|etc)(/|$)", "mkdir -p /var/ftp/pub; chkconfig --add vsftpd\n",
          'if [ "$1" = 0 ]; then service vsftpd stop >/dev/null 2>&1; chkconfig --del vsftpd; fi\n')
    d = [("etc/dhcp/dhcpd.conf", DHCPD_CONF.encode(), 0o644), ("usr/share/doc/dhcp-4.4.3/dhcpd.conf.sample", DHCPD_SAMPLE.encode(), 0o644),
         ("etc/sysconfig/dhcpd", b'# Command line options here, such as the interface: DHCPDARGS=eth0\nDHCPDARGS=\n', 0o644), ("etc/rc.d/init.d/dhcpd", script["dhcpd"], 0o755),
         ("var/lib/dhcpd/dhcpd.leases", b"", 0o644)]
    tars = [apk(older[n]) for n in ("dhcp", "dhcp-server-vanilla", "dhcp-doc") if n in older]
    build("dhcp", older["dhcp"], tars, d, r"(usr/share/(doc|info|licenses)|usr/share/man/man[35]/(dhclient|omapi|omshell)|usr/share/man/man8/dhclient|var|etc)(/|$)",
          "chkconfig --add dhcpd; ln -sf dhcp/dhcpd.conf /etc/dhcpd.conf\n",
          'if [ "$1" = 0 ]; then service dhcpd stop >/dev/null 2>&1; chkconfig --del dhcpd; rm -f /etc/dhcpd.conf; fi\n')
    return out


# ---------------------------------------------------------------- what the browser gets
def template(files, rpmdb):
    """Everything outside /usr, as the .tar.gz the machine unpacks onto its new disk."""
    buf = io.BytesIO()
    with tarfile.open(fileobj=buf, mode="w", format=tarfile.GNU_FORMAT) as t:
        def add(path, kind, mode, user="root", group="root", data=b"", target="", mtime=WHEN):
            i = tarfile.TarInfo(path)
            i.type, i.mode, i.uid, i.gid, i.mtime = kind, mode, UID.get(user, 0), GID.get(group, 0), mtime
            i.linkname, i.size = target, len(data)
            t.addfile(i, io.BytesIO(data) if data else None)
        for d, mode in (("dev", 0o755), ("proc", 0o555), ("sys", 0o555), ("run", 0o755), ("tmp", 0o1777), ("usr", 0o755), ("home", 0o755), ("mnt", 0o755),
                        ("media", 0o755), ("opt", 0o755), ("srv", 0o755), ("root", 0o750), ("etc", 0o755), ("var", 0o755)):
            add(d, tarfile.DIRTYPE, mode)
        for d, target in MERGE.items():
            add(d, tarfile.SYMTYPE, 0o777, target=target)
        for path in sorted(files.at):
            n = files.at[path]
            top = path.split("/")[0]
            if top in ("usr", "dev", "proc", "sys", "run", "tmp") or path.startswith(("var/run/", "var/lock/"))                     or path in ("root", "home", "etc", "var", "mnt", "media", "opt", "srv"):
                continue
            kind = {"d": tarfile.DIRTYPE, "l": tarfile.SYMTYPE, "f": tarfile.REGTYPE}[n["t"]]
            add(path, kind, n["mode"], n["user"], n["group"], n.get("data", b""), n.get("target", ""), n["mtime"])
        add("var/lib/rpm/rpmdb.sqlite", tarfile.REGTYPE, 0o644, data=rpmdb)
    return gzip.compress(buf.getvalue(), 9, mtime=0)


def mbr():
    """The first sector of the first disk: sda1 (Linux, bootable) and sda2 (swap)."""
    total, swap = DISK_MB * 2048, SWAP_MB * 2048
    first = 2048
    rows = [(0x80, 0x83, first, total - swap - first), (0, 0x82, total - swap, swap)]
    table = b"".join(bytes([boot, 0xFE, 0xFF, 0xFF, kind, 0xFE, 0xFF, 0xFF]) + start.to_bytes(4, "little") + size.to_bytes(4, "little") for boot, kind, start, size in rows)
    return b"\0" * 440 + b"FoCT" + b"\0\0" + table + b"\0" * (64 - len(table)) + b"\x55\xaa"


def main(out=None, downloads=None, say=None):
    """Build web/runtimes/linuxlab (tools/setup.py's "linuxlab" step calls this with its own folders and log)."""
    global OUT, log
    OUT = Path(out or OUT)
    base.DL = Path(downloads or base.DL)
    if say:
        log = base.log = say
    t0 = time.time()
    log("Linux Lab: downloading and checking ...")
    pkgs = base.index("main") + base.index("community")
    by_name = {p["P"]: p for p in pkgs}
    chosen = resolve(pkgs, PACKAGES + list(CD))
    for n in GNOME:                                                # (these alone: their programs are not installed)
        if n in by_name:
            chosen[n] = by_name[n]
    older = older_packages()
    for n in ("shadow", "shadow-login"):
        chosen[n] = older[n]
    docs = {}
    for n in MAN:
        if n + "-doc" in by_name:
            docs[n + "-doc"] = dict(by_name[n + "-doc"], of=next((c for c in chosen if chosen[c].get("o") == n and NAMES.get(c, c) in (n, NAMES.get(n, n))), n))
    if "shadow-doc" in docs:
        docs["shadow-doc"] = dict(older["shadow-doc"], of="shadow")
    kernel = by_name["linux-virt"]
    log(f"  {len(chosen)} Alpine packages, {len(docs)} with manual pages")

    files = collect(chosen, docs, kernel, older)
    with apk(by_name["tzdata"]) as t:
        tz = t.extractfile("usr/share/zoneinfo/Asia/Calcutta").read()
    adjust(files, tz)
    for name, data in cd_packages(chosen, older).items():
        files.file(f"usr/share/foct/cdrom/Server/{name}", data, "-")
    rpmdb = rpm_database(files, chosen, kernel, older)
    files.file("usr/share/foct/template.tar.gz", template(files, rpmdb), "-")

    (OUT / "linux" / "flat").mkdir(parents=True, exist_ok=True)    # flat/ is kept between builds
    for p in (OUT / "linux").iterdir():
        if p.name != "flat":
            p.unlink()
    flat = OUT / "linux" / "flat"
    tree = base.Tree(flat)
    for path, n in sorted(files.at.items()):
        if not path.startswith("usr/") and path != "usr":
            continue
        meta = {"mode": n["mode"], "uid": UID.get(n["user"], 0), "gid": GID.get(n["group"], 0), "mtime": n["mtime"]}
        if n["t"] == "d":
            tree.put(path, dict(meta, t="d", kids={}))
        elif n["t"] == "l":
            tree.put(path, dict(meta, t="l", target=n["target"]))
        else:
            tree.put(path, dict(meta, t="f", size=len(n["data"]), name=tree.blob(n["data"])))
    for d in ("dev", "proc", "sys", "tmp", "etc"):                 # (the 9p root is also where the disk is formatted from)
        tree.put(d, {"t": "d", "mode": 0o755, "uid": 0, "gid": 0, "mtime": WHEN, "kids": {}})
    for d, target in MERGE.items():
        tree.symlink(d, target)
    fs = tree.json()
    (OUT / "linux" / "fs.json").write_text(json.dumps(fs, separators=(",", ":")), encoding="utf-8")
    for p in flat.iterdir():
        if p.name.split(".gz")[0] not in tree.blobs:
            p.unlink()
    log(f"  /usr: {fs['size'] >> 20} MB in {len(tree.blobs)} files; outside it: {len(files.at['usr/share/foct/template.tar.gz']['data']) >> 10} KB packed")

    with apk(kernel) as t:
        names = t.getnames()
        (OUT / "linux" / "vmlinuz-virt").write_bytes(t.extractfile("boot/vmlinuz-virt").read())
        moddir = next(n for n in names if n.endswith("/modules.dep")).rsplit("/", 1)[0]
        deps = {}
        for line in t.extractfile(moddir + "/modules.dep").read().decode().splitlines():
            mod, _, rest = line.partition(":")
            deps[mod] = rest.split()
        order = []

        def need(path):
            for d in deps.get(path, []):
                need(d)
            if path not in order:
                order.append(path)
        for m in MODULES + DISK_MODULES:
            if m == DISK_MODULES[0]:
                early = len(order)
            need(next(k for k in deps if re.search(rf"/{re.escape(m)}\.ko(\.gz)?$", k)))
        mods = [(Path(p).name.split(".ko")[0], gzip.decompress(t.extractfile(f"{moddir}/{p}").read())) for p in order]
    with apk(by_name["busybox-static"]) as t:
        busybox = t.extractfile("bin/busybox.static").read()
    init = INIT.replace("__MODULES__", " ".join(n for n, _ in mods[:early])).replace("__DISK__", " ".join(n for n, _ in mods[early:])).encode()
    d = lambda n: (n, S_IFDIR | 0o755, b"", (0, 0))  # noqa: E731
    entries = [d("bin"), ("bin/busybox", S_IFREG | 0o755, busybox, (0, 0)), ("bin/sh", S_IFLNK | 0o777, b"busybox", (0, 0)), d("dev"),
               ("dev/console", 0o020600, b"", (5, 1)), d("proc"), d("sys"), d("newroot"), d("lower"), d("lib"), d("lib/modules"),
               ("init", S_IFREG | 0o755, init, (0, 0)), ("mbr.bin", S_IFREG | 0o644, mbr(), (0, 0))]
    entries += [(f"lib/modules/{n}.ko", S_IFREG | 0o644, data, (0, 0)) for n, data in mods]
    (OUT / "linux" / "initramfs.gz").write_bytes(gzip.compress(base.cpio(entries), 9, mtime=0))
    log(f"  kernel {kernel['V']}, drivers: {', '.join(n for n, _ in mods)}")
    stamp = hashlib.sha256()
    for f in ("fs.json", "vmlinuz-virt", "initramfs.gz"):
        stamp.update((OUT / "linux" / f).read_bytes())
    (OUT / "linux" / "version.txt").write_text(stamp.hexdigest()[:16], encoding="utf-8")
    (OUT / ".foct-version").write_text(version(), encoding="utf-8")
    total = sum(f.stat().st_size for f in OUT.rglob("*") if f.is_file())
    log(f"Linux Lab built in {time.time() - t0:.0f} s: {total >> 20} MB in web/runtimes/linuxlab")


if __name__ == "__main__":
    main()
