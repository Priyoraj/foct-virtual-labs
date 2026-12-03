// FoCT Virtual Labs - Linux Lab: worked examples, the practicals' solutions first. In the lab, a line starting with #
// explains, every other line is a command that a click types into a terminal (a heredoc, up to its end word, is one
// command), and "#@ client" or "#@ station1" says which machine's terminal the commands after it go to.
// During an exam the lab server sends this file empty (server/exam_mode.py, EXAMPLE_STUBS); a teacher can hide any of
// these on the examples page (the title is the key).
export const EXAMPLES = [
  { title: "Practical 1: grep, cut, tr and sed", about: "Filters on /etc/passwd and on the output of ps.", text: String.raw`# The lines of /etc/passwd that contain /sbin/nologin
grep /sbin/nologin /etc/passwd
# Only the lines of ps's output that contain init (ps -ef lists every process; plain ps only this terminal's)
ps -ef | grep init
# The GIDs: the 4th field of each line, the fields being separated by :
cut -d: -f4 /etc/passwd
# The same list sorted, each GID once
cut -d: -f4 /etc/passwd | sort -n | uniq
# The letters a-f changed to A-F, on the screen only (the file stays as it is)
tr a-f A-F < /etc/passwd
# The same with sed
sed 'y/abcdef/ABCDEF/' /etc/passwd
` },
  { title: "Practicals 2-3: the network alias eth0:0", about: "A second address on eth0, with gateway and DNS server, that comes up at every start.", text: String.raw`# An alias is a second address on the same network card. Red Hat keeps the settings of each interface in a file of
# its own, /etc/sysconfig/network-scripts/ifcfg-<name>: the alias gets ifcfg-eth0:0
cat > /etc/sysconfig/network-scripts/ifcfg-eth0:0 <<'END'
DEVICE=eth0:0
BOOTPROTO=static
IPADDR=172.16.0.1
NETMASK=255.255.0.0
GATEWAY=172.16.0.254
DNS1=4.2.2.1
ONBOOT=yes
END
# Bring it up now (at every start, the network service does it: ONBOOT=yes)
ifup eth0:0
# Check: the address, the default route and the DNS server
ifconfig eth0:0
ip addr show eth0
route -n
cat /etc/resolv.conf
# (Without the file, an alias lasts until the next start:  ifconfig eth0:0 172.16.0.1 netmask 255.255.0.0 up)
` },
  { title: "Practical 4: a password policy for john", about: "Password ageing and account expiry with chage.", text: String.raw`useradd john
# -m minimum days between password changes, -M maximum days, -I inactive days after the password expires,
# -E the day the account expires (date works out the day 6 months from today)
chage -m 4 -M 15 -I 2 -E $(date -d '+6 months' +%Y-%m-%d) john
# Check
chage -l john
grep john /etc/shadow
` },
  { title: "Practical 5: users and groups", about: "Groups with given GIDs, users in them, one password for all, and id.", text: String.raw`groupadd -g 1000 sales
groupadd -g 1100 HR
groupadd -g 1200 web
# -G: the groups a user is in, besides the user's own group
useradd -G sales Joshua
useradd -G sales alex
useradd -G HR dax
useradd -G HR bryan
useradd -G web zak
useradd -G web ed
useradd -G sales,HR,web manager
# The same password for all of them (passwd name asks for it; chpasswd reads name:password lines)
for u in Joshua alex dax bryan zak ed manager; do echo "$u:123@iMs" | chpasswd; done
# Log in as each one and run id
for u in Joshua alex dax bryan zak ed manager; do su - $u -c id; done
# Or log in on the second terminal (station1, log in) with the password, type id, then exit
grep -E 'sales|HR|web' /etc/group
` },
  { title: "Practical 6: access control lists", about: "setfacl gives a group and two users their own permissions on a directory.", text: String.raw`groupadd Admin
groupadd Web
useradd John
useradd Jimmy
mkdir -p /depts/tech
chown root:Admin /depts/tech
# ACL entries: the group Web gets rwx, John r-x, Jimmy rwx
setfacl -m g:Web:rwx /depts/tech
setfacl -m u:John:r-x /depts/tech
setfacl -m u:Jimmy:rwx /depts/tech
getfacl /depts/tech
# ls shows a + after the permissions when there are ACL entries
ls -ld /depts/tech
# Try them: John may look in but not write, Jimmy may write
su - John -c 'ls -la /depts/tech; touch /depts/tech/john.txt'
su - Jimmy -c 'touch /depts/tech/jimmy.txt; ls -l /depts/tech'
` },
  { title: "Practical 7: SUID and SGID files", about: "find with -perm.", text: String.raw`# -perm -4000: the SUID bit is set; -perm -2000: the SGID bit (2>/dev/null hides "Permission denied")
find / -perm -4000 -type f 2>/dev/null
find / -perm -2000 -type f 2>/dev/null
# Both at once: /6000 means "any of these bits", and -ls shows each one like ls -l
find / -perm /6000 -type f -ls 2>/dev/null
` },
  { title: "Practical 8: runlevel 3 by default", about: "The initdefault line of /etc/inittab, init and runlevel.", text: String.raw`# The default runlevel is the number in the initdefault line of /etc/inittab
grep initdefault /etc/inittab
sed -i 's/^id:[0-9]:initdefault:/id:3:initdefault:/' /etc/inittab
grep initdefault /etc/inittab
# Change to runlevel 3 now (a restart would do it too), and check: runlevel shows the previous and the current one
init 3
runlevel
# On Red Hat Enterprise Linux 5 the X server is set up from runlevel 3 with
#     system-config-display --reconfig
# which writes /etc/X11/xorg.conf; then startx (or init 5) starts the desktop. This lab's machine has no desktop.
` },
  { title: "Practical 9: processes by CPU use", about: "ps with chosen columns, sorted by %CPU.", text: String.raw`# -e every process; -o the columns: %CPU, process ID, command name; --sort=-pcpu: highest %CPU first
ps -eo pcpu,pid,comm --sort=-pcpu
# The same with sort: -k1 the first column, -n as numbers, -r highest first
ps -eo pcpu,pid,comm | sort -k1 -nr
# ps aux has a %CPU column too
ps aux --sort=-%cpu | head
# top shows it live, sorted by %CPU (q quits)
top
` },
  { title: "Practical 10: SUID, SGID and the sticky bit", about: "One example of each bit, in /practice.", text: String.raw`mkdir /practice
# SUID (s in the owner's x place): a program runs with the rights of its owner, not of the user who runs it.
# passwd is one: it writes /etc/shadow for any user.
ls -l /usr/bin/passwd
# An example: a copy of id, owned by root, with the SUID bit
cp /usr/bin/id /practice/id
chmod u+s /practice/id
ls -l /practice/id
# Another user runs it: the effective user (euid) is root
su -s /bin/sh nobody -c /practice/id
# SGID on a directory (s in the group's x place): what is made in it gets the directory's group, not the user's own
mkdir /practice/shared
chgrp users /practice/shared
chmod g+s /practice/shared
touch /practice/shared/file1
ls -ld /practice/shared
ls -l /practice/shared
# The sticky bit (t in the others' x place): in a directory everyone may write in, only a file's owner (or root)
# may delete or rename it. /tmp has it.
mkdir /practice/drop
chmod 1777 /practice/drop
ls -ld /practice/drop /tmp
# As numbers: 4000 SUID, 2000 SGID, 1000 sticky, before the usual three digits (chmod 4755, 2775, 1777)
` },
  { title: "Practical 11: the bash prompt", about: "Show, change and restore PS1, and add the history number.", text: String.raw`# The primary prompt is the shell variable PS1
echo $PS1
# Keep it, to put it back later
OLD=$PS1
# A fixed text as the prompt
PS1='ITIMS-> '
# Put the original back
PS1=$OLD
# \! is the number of the command in the history: put it between the host name and the $
PS1='[\u@\h \!]\$ '
# (\u user, \h host name, \W directory, \t time, \$ # for root and $ for others. A new shell has the usual
# prompt again: to keep a change, put the PS1= line into ~/.bashrc)
` },
  { title: "Practical 12: rpm and the FTP packages", about: "rpm -q, rpm -ivh from the CD, rpm -qc, service and chkconfig.", text: String.raw`# Installed? rpm -q asks rpm's database
rpm -q ftp
rpm -q vsftpd
# The packages are on the machine's CD, mounted on /media/cdrom
ls /media/cdrom/Server
rpm -ivh /media/cdrom/Server/ftp-*.rpm /media/cdrom/Server/vsftpd-*.rpm
rpm -q ftp vsftpd
# The configuration files that come with a package
rpm -qc vsftpd
# The FTP service: start it now, and at every start-up
service vsftpd start
chkconfig vsftpd on
chkconfig --list vsftpd
` },
  { title: "Practical 13: questions for rpm", about: "rpm -ql, rpm -qa and rpm -qf.", text: String.raw`# The files of a package: -l (list)
rpm -ql initscripts
# Every installed package (-a), with gnome in its name
rpm -qa | grep gnome
# The package a file came from: -f
rpm -qf /etc/inittab
# More about a package: -i (information)
rpm -qi initscripts
` },
  { title: "Practical 14: a cron job", about: "A backup of /home at 5:00 pm every Saturday.", text: String.raw`# Each crontab line: minute hour day-of-month month day-of-week command. 5:00 pm is hour 17, Saturday is day 6.
# crontab -e opens your jobs in vi (i to type, Esc then :wq to save); this adds the line without an editor:
mkdir -p /backup
(crontab -l 2>/dev/null; echo '0 17 * * 6 tar -czf /backup/home-$(date +\%F).tar.gz /home') | crontab -
crontab -l
# crond runs the jobs, and logs them in /var/log/cron
service crond status
` },
  { title: "Practical 15: the system date", about: "date sets the clock; hwclock -s puts it back.", text: String.raw`# date MMDDhhmmYYYY: 1 March (0301), 1:00 pm (1300), 1990
date 030113001990
date
# Back to the right time, from the machine's hardware clock
hwclock -s
date
` },
  { title: "Practical 16: owners and permissions", about: "cp, chown and chmod.", text: String.raw`cp /etc/fstab /tmp/newfstab
useradd Jack
groupadd admin
chown Jack:admin /tmp/newfstab
# rwx for the owner (4+2+1 = 7), rw- for the group (4+2 = 6), nothing for others (0)
chmod 760 /tmp/newfstab
ls -l /tmp/newfstab
# The same with letters:  chmod u=rwx,g=rw,o= /tmp/newfstab
` },
  { title: "Practical 17: SELinux and the firewall", about: "Enforcing SELinux, and an iptables rule that keeps ssh out.", text: String.raw`# SELinux enforcing now (setenforce) and after a restart (/etc/selinux/config).
# (This lab's kernel does not enforce SELinux; the commands and the file work as on Red Hat.)
setenforce 1
sed -i 's/^SELINUX=.*/SELINUX=enforcing/' /etc/selinux/config
getenforce
sestatus
# The firewall: reject ssh (TCP port 22), let the rest in
iptables -A INPUT -p tcp --dport 22 -j REJECT
iptables -L INPUT -n --line-numbers
# Keep the rules (in /etc/sysconfig/iptables) and start the firewall with the system
service iptables save
chkconfig iptables on
#@ client
# From the client: ssh is refused now
ssh root@192.168.0.1
` },
  { title: "Practical 18: an FTP server", about: "Anonymous download and upload, two users refused, the private network only.", text: String.raw`# The FTP server, vsftpd (practical 12 installs it)
rpm -q vsftpd || rpm -ivh /media/cdrom/Server/vsftpd-*.rpm
# Anonymous users see /var/ftp. A file to download, and a directory they may upload into (the user ftp must be
# able to write in it; /var/ftp itself must not be writable)
echo "Welcome to station1's FTP server" > /var/ftp/pub/readme.txt
mkdir -p /var/ftp/pub/upload
chown ftp:ftp /var/ftp/pub/upload
# In /etc/vsftpd/vsftpd.conf: anonymous_enable=YES and write_enable=YES are there; take the # off the upload lines
sed -i 's/^#anon_upload_enable=YES/anon_upload_enable=YES/; s/^#anon_mkdir_write_enable=YES/anon_mkdir_write_enable=YES/' /etc/vsftpd/vsftpd.conf
grep -E '^(anonymous_enable|write_enable|anon_upload_enable|anon_mkdir_write_enable|userlist)' /etc/vsftpd/vsftpd.conf
# John and Carel may not log in: vsftpd refuses the users in /etc/vsftpd/user_list (userlist_enable=YES)
useradd John
useradd Carel
echo John >> /etc/vsftpd/user_list
echo Carel >> /etc/vsftpd/user_list
# Only the private network may reach the FTP port (21): reject everyone else
iptables -A INPUT -p tcp --dport 21 ! -s 192.168.0.0/24 -j REJECT
service iptables save
service vsftpd restart
chkconfig vsftpd on
#@ client
# From the client: log in as anonymous (any password), download, upload
ftp 192.168.0.1
anonymous
guest@example.com
cd pub
get readme.txt
cd upload
put /etc/hosts hosts.txt
ls
bye
cat readme.txt
# John is refused
ftp 192.168.0.1
John
bye
` },
  { title: "Practical 19: RAID 1", about: "Two partitions, mdadm, a file system on /data, fstab and mdadm.conf.", text: String.raw`# Two partitions of 100 MB on the second disk, /dev/sdb, of type fd (Linux raid autodetect).
# fdisk's keys: n new, p primary, 1 its number, Enter for the first sector, +100M its size; t its type; w write.
# (These steps expect practicals 19, 20 and 23 to be done in this order, on an empty /dev/sdb.)
fdisk /dev/sdb <<'END'
n
p
1

+100M
t
fd
n
p
2

+100M
t
2
fd
w
END
partprobe /dev/sdb
fdisk -l /dev/sdb
# The RAID 1 array: a mirror of the two partitions
mdadm --create /dev/md0 --level=1 --raid-devices=2 --run /dev/sdb1 /dev/sdb2
cat /proc/mdstat
mdadm --detail /dev/md0
mkfs.ext4 /dev/md0
mkdir /data
mount /dev/md0 /data
# At every start: mdadm.conf puts the array together, and fstab mounts it
mdadm --detail --scan > /etc/mdadm.conf
echo '/dev/md0   /data   ext4   defaults   0 0' >> /etc/fstab
df -h /data
` },
  { title: "Practical 20: LVM", about: "Physical volumes, a volume group, a logical volume, and extending it.", text: String.raw`# An extended partition (3) on /dev/sdb, and in it two logical ones (5 and 6) of 100 MB, type 8e (Linux LVM).
# (After practical 19: partitions 1 and 2 are there already.)
fdisk /dev/sdb <<'END'
n
e
3


n
l

+100M
t
5
8e
n
l

+100M
t
6
8e
w
END
partprobe /dev/sdb
pvcreate /dev/sdb5 /dev/sdb6
vgcreate volgrp /dev/sdb5 /dev/sdb6
vgs
lvcreate -L 40M -n lvexam volgrp
mkfs.ext4 /dev/volgrp/lvexam
mkdir /exam
mount /dev/volgrp/lvexam /exam
df -h /exam
# Extend it to 80 MB: first the logical volume, then the file system on it (it can stay mounted)
lvextend -L 80M /dev/volgrp/lvexam
resize2fs /dev/volgrp/lvexam
df -h /exam
echo '/dev/volgrp/lvexam   /exam   ext4   defaults   0 0' >> /etc/fstab
lvs
` },
  { title: "Practical 21: a DHCP server", about: "dhcpd for 65 computers, tried from the client.", text: String.raw`rpm -ivh /media/cdrom/Server/dhcp-*.rpm
# A subnet for this network, with a range of 65 addresses (101 to 165). /etc/dhcpd.conf is a link to this file.
cat > /etc/dhcp/dhcpd.conf <<'END'
ddns-update-style none;
authoritative;

subnet 192.168.0.0 netmask 255.255.255.0 {
    option routers              192.168.0.1;
    option subnet-mask          255.255.255.0;
    option domain-name          "example.com";
    option domain-name-servers  192.168.0.1;
    range 192.168.0.101 192.168.0.165;
    default-lease-time 21600;
    max-lease-time 43200;
}
END
# Check the settings, then start it now and at every start
dhcpd -t
service dhcpd start
chkconfig dhcpd on
#@ client
# Ask for an address. (udhcpc only asks here and keeps the client's own address; dhclient eth0 would use it.)
udhcpc -i eth0 -n -q -s /bin/true
#@ station1
# The addresses given
cat /var/lib/dhcpd/dhcpd.leases
` },
  { title: "Practical 22: NFS and autofs", about: "/share for the network only, mounted on the client by autofs.", text: String.raw`mkdir /share
echo "Shared from station1" > /share/readme.txt
# /etc/exports: the directory, then who may use it (this network only) and how
echo '/share   192.168.0.0/24(rw,sync)' >> /etc/exports
service rpcbind start
service nfs start
chkconfig rpcbind on
chkconfig nfs on
exportfs -v
#@ client
# What station1 shares
showmount -e 192.168.0.1
# autofs: auto.master says /data is looked after with the map /etc/auto.data, whose key "share" is station1's /share
echo '/data   /etc/auto.data' >> /etc/auto.master
echo 'share   -rw   192.168.0.1:/share' > /etc/auto.data
service autofs start
chkconfig autofs on
# Using /data/share mounts it
ls /data/share
cat /data/share/readme.txt
mount | grep /data/share
` },
  { title: "Practical 23: disk quotas", about: "A quota for neo on /quota, tried with dd.", text: String.raw`# A logical partition (7) of 100 MB for /quota. (After practicals 19 and 20, which made partitions 1, 2, 3, 5 and 6.)
fdisk /dev/sdb <<'END'
n
l

+100M
w
END
partprobe /dev/sdb
mkfs.ext4 /dev/sdb7
mkdir /quota
# usrquota: user quotas on this file system
echo '/dev/sdb7   /quota   ext4   defaults,usrquota   0 0' >> /etc/fstab
mount /quota
chmod 1777 /quota
# The quota file, then quotas on (quotaon's note about ext4's own quota feature does not matter here: Red Hat 5 uses
# quota files like this one)
quotacheck -cum /quota
quotaon /quota
useradd neo
# neo's limits, in 1 KB blocks: soft 40, hard 50 (edquota neo opens the same in vi)
setquota -u neo 40 50 0 0 /quota
repquota /quota
# 30 KB fits, 70 KB does not
su - neo -c 'dd if=/dev/zero of=/quota/somefile bs=1024 count=30'
su - neo -c 'dd if=/dev/zero of=/quota/somefile bs=1024 count=70'
quota -u neo
` },
  { title: "Redirection, pipes and filters", about: "Unit III: > >> < 2> and |, with sort, uniq, cut, grep, awk, sed, tr and tee.", text: String.raw`# > writes a command's output into a file (replacing it), >> adds to its end, < gives a file as the input
ls /etc > files.txt
wc -l < files.txt
date >> files.txt
tail -n 2 files.txt
# 2> is where the errors go; 2>&1 sends them with the output
ls /etc/passwd /nothing 2> errors.txt
cat errors.txt
ls /etc/passwd /nothing > all.txt 2>&1
cat all.txt
# A pipe gives one command's output to the next: the largest files in /etc
ls -lS /etc | head -n 6
# The login shells, and how many users have each
cut -d: -f7 /etc/passwd | sort | uniq -c
# grep counts, awk picks fields, sed edits, tr changes characters
grep -c nologin /etc/passwd
awk -F: '$3 >= 500 {print $1, $6}' /etc/passwd
sed -n '1,5p' /etc/passwd | tr : ' '
# tee writes into a file and passes the text on
ps -e | tee processes.txt | wc -l
` },
  { title: "Processes and background jobs", about: "Unit III: &, jobs, fg, bg, kill, nice, nohup, pstree and top.", text: String.raw`# & runs a command in the background; jobs lists your background jobs
sleep 300 &
sleep 400 &
jobs
# fg %1 would bring the first back to the foreground (Ctrl+Z stops it, bg lets it go on in the background)
kill %1
jobs
ps -ef | grep sleep
pkill sleep
# nice starts a command with a lower priority (a higher nice value); renice changes it later
nice -n 10 sleep 200 &
ps -o pid,ni,comm
renice -n 15 -p $!
ps -o pid,ni,comm
kill $!
# nohup keeps a command running after you log out
nohup sleep 100 > /dev/null 2>&1 &
# The processes as a tree; top shows them live (q quits)
pstree -p
top
` },
  { title: "Remote access: ssh, scp and rsync", about: "Unit III: logging in from the client, copying files, and keys.", text: String.raw`#@ client
# Log in to station1 from the client (root's password is foct123; answer yes the first time); exit comes back
ssh root@192.168.0.1
hostname
exit
# One command on station1
ssh root@station1.example.com uptime
# Copying files over ssh
scp /etc/hosts root@192.168.0.1:/tmp/hosts-from-client
rsync -av /etc/sysconfig/ root@192.168.0.1:/tmp/client-sysconfig/
# Logging in with a key instead of a password: make a key pair, put the public key on station1
ssh-keygen -t ed25519 -N '' -f /root/.ssh/id_ed25519
ssh-copy-id root@192.168.0.1
ssh root@192.168.0.1 hostname
` },
  { title: "Backups: tar, cpio and dd", about: "Unit II: archives, restoring them, and copying raw blocks.", text: String.raw`# tar: c makes an archive, z compresses it with gzip, v lists the files, f names the archive
tar -czvf /root/etc-backup.tar.gz /etc
# t lists what is in it, x unpacks it (-C: where)
tar -tzf /root/etc-backup.tar.gz | head
mkdir -p /tmp/restore
tar -xzf /root/etc-backup.tar.gz -C /tmp/restore
ls /tmp/restore/etc | head
# cpio reads the names of the files to copy from its input
find /etc/sysconfig | cpio -ov > /root/sysconfig.cpio
cpio -itv < /root/sysconfig.cpio | head
# dd copies raw blocks: here the first sector of the disk, with its partition table
dd if=/dev/sda of=/root/mbr.bin bs=512 count=1
ls -l /root/mbr.bin
` },
  { title: "Disks and file systems", about: "Unit II: partitions, mkfs, mount, fsck, labels and du, on a file system in a file.", text: String.raw`# The disks, their partitions, and the mounted file systems
fdisk -l
lsblk
df -h
# A small file system in a file (a loop device), to try mkfs, mount and fsck without a partition
modprobe loop
dd if=/dev/zero of=/root/disk.img bs=1M count=20
mkfs.ext4 -F -L practice /root/disk.img
mkdir -p /mnt/practice
mount -o loop /root/disk.img /mnt/practice
df -h /mnt/practice
cp /etc/passwd /mnt/practice/
ls -l /mnt/practice
umount /mnt/practice
# fsck checks a file system that is not mounted
fsck.ext4 -f /root/disk.img
# Labels and UUIDs (fstab can name a file system by them)
blkid /root/disk.img
e2label /root/disk.img
# The space directories take
du -sh /etc /var /root
` },
  { title: "Kernel modules and settings", about: "Unit II: uname, lsmod, modinfo, modprobe and sysctl.", text: String.raw`uname -r
# The modules loaded now, and what one of them is
lsmod
modinfo loop
# Load a module (with the ones it needs), and remove it
modprobe -v loop
lsmod | grep loop
modprobe -r loop
# The modules this kernel has
ls /lib/modules/$(uname -r)/kernel/drivers/net | head
# Settings of the running kernel: sysctl, or the files in /proc/sys (/etc/sysctl.conf sets them at every start)
sysctl net.ipv4.ip_forward
sysctl -w net.ipv4.ip_forward=1
cat /proc/sys/net/ipv4/ip_forward
` },
  { title: "DNS with BIND", about: "Unit IV: a zone for example.com, named, and dig, host and nslookup.", text: String.raw`# A zone for example.com, in named's settings
cat >> /etc/named.conf <<'END'
zone "example.com" IN {
    type primary;
    file "example.com.zone";
};
END
# The zone's records: SOA, the name server, a mail server, addresses, an alias
cat > /var/named/example.com.zone <<'END'
$TTL 1D
@         IN SOA   station1.example.com. root.example.com. ( 2026120101 1D 1H 1W 1D )
          IN NS    station1.example.com.
          IN MX 10 station1.example.com.
station1  IN A     192.168.0.1
client    IN A     192.168.0.100
www       IN CNAME station1
END
chgrp named /var/named/example.com.zone
named-checkconf
named-checkzone example.com /var/named/example.com.zone
service named start
dig @192.168.0.1 www.example.com
host client.example.com 192.168.0.1
#@ client
nslookup station1.example.com 192.168.0.1
` },
  { title: "A web server: Apache", about: "Unit IV: httpd, a page, and a visit from the client.", text: String.raw`echo '<h1>Welcome to station1.example.com</h1>' > /var/www/html/index.html
service httpd start
chkconfig httpd on
wget -qO- http://localhost/
#@ client
wget -qO- http://192.168.0.1/
#@ station1
# Who asked for what: the access log (the settings are in /etc/httpd/conf/httpd.conf)
ls /var/log/httpd
tail /var/log/httpd/access.log
` },
  { title: "Sharing with Windows: Samba", about: "Unit IV: a share in smb.conf, testparm, smbpasswd and smbclient.", text: String.raw`mkdir -p /srv/samba/public
chmod 777 /srv/samba/public
# A share anyone may use, in /etc/samba/smb.conf
cat >> /etc/samba/smb.conf <<'END'

[public]
    path = /srv/samba/public
    read only = no
    guest ok = yes
END
testparm -s
# A Samba user (smbpasswd -a asks for the password; -s reads it from the input)
useradd -M -s /sbin/nologin smbuser
printf 'Smb@123\nSmb@123\n' | smbpasswd -s -a smbuser
service smb start
#@ client
smbclient -L //192.168.0.1 -N
smbclient //192.168.0.1/public -N -c 'put /etc/hosts hosts.txt; ls'
` },
  { title: "Mail with Postfix", about: "Unit IV: postfix, mail and the mail log.", text: String.raw`service postfix start
useradd mailuser
echo "Hello from root" | mail -s "A test" mailuser
# The queue (empty once the mail is delivered), the log, and the user's mailbox
mailq
tail /var/log/maillog
cat /var/spool/mail/mailuser
` },
  { title: "inodes and links", about: "Unit V: ls -i, stat, df -i, hard and symbolic links.", text: String.raw`# Every file is an inode: its number, its information (stat), and the inodes a file system has
ls -li /etc/passwd
stat /etc/passwd
df -i /
# A hard link is a second name for the same inode; a symbolic link is a small file holding a path
echo hello > /root/a.txt
ln /root/a.txt /root/hard.txt
ln -s /root/a.txt /root/soft.txt
ls -li /root/a.txt /root/hard.txt /root/soft.txt
# Remove the first name: the hard link still has the data, the symbolic link points at nothing
rm -f /root/a.txt
cat /root/hard.txt
cat /root/soft.txt
` },
  { title: "System calls in C", about: "Unit V: open, read, write, lseek, close, stat, fstat, link, unlink, pipe and dup.", text: String.raw`cat > syscalls.c <<'END'
#include <stdio.h>
#include <fcntl.h>
#include <unistd.h>
#include <sys/stat.h>
#include <sys/wait.h>

int main(void) {
    char buf[64];
    struct stat st;
    /* open, write, lseek, read, close */
    int fd = open("demo.txt", O_RDWR | O_CREAT | O_TRUNC, 0644);
    if (fd < 0) { perror("open"); return 1; }
    write(fd, "Hello, system calls!\n", 21);
    lseek(fd, 7, SEEK_SET);                       /* back to the word "system" */
    ssize_t n = read(fd, buf, 6);
    buf[n] = '\0';
    printf("read after lseek: %s\n", buf);
    /* fstat: what the inode says */
    fstat(fd, &st);
    printf("inode %lu, %ld bytes, %lu link(s), mode %o\n", (unsigned long) st.st_ino, (long) st.st_size,
           (unsigned long) st.st_nlink, (unsigned) (st.st_mode & 0777));
    close(fd);
    /* link and unlink: a second name for the same inode */
    link("demo.txt", "demo-link.txt");
    stat("demo.txt", &st);
    printf("after link: %lu links\n", (unsigned long) st.st_nlink);
    unlink("demo-link.txt");
    /* pipe and dup2: a child's standard output becomes the pipe */
    int p[2];
    pipe(p);
    if (fork() == 0) {
        close(p[0]);
        dup2(p[1], 1);
        execlp("date", "date", (char *) NULL);
        _exit(1);
    }
    close(p[1]);
    n = read(p[0], buf, sizeof buf - 1);
    buf[n > 0 ? n : 0] = '\0';
    wait(NULL);
    printf("from the pipe: %s", buf);
    return 0;
}
END
gcc syscalls.c -o syscalls
./syscalls
` },
  { title: "sudo: rights for a user", about: "Unit IV security: a user who may run a few commands as root.", text: String.raw`useradd student1
echo 'student1:Linux@123' | chpasswd
# A rule in /etc/sudoers.d (visudo edits /etc/sudoers itself, and checks it)
echo 'student1 ALL=(ALL) /sbin/service, /usr/bin/tail' > /etc/sudoers.d/student1
chmod 440 /etc/sudoers.d/student1
# As student1: sudo -l lists what they may do, and asks for their password (Linux@123)
su - student1
sudo -l
sudo service crond status
exit
` },
];
