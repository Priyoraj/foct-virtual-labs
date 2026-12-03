// FoCT Virtual Labs - Linux Lab: the practicals of the Linux Administration course (23BCSI321R), as tasks. Their hints
// and "Check my work" are in checks.txt, and their solutions are examples (examples.js): during an exam the lab server
// sends both empty, so an exam shows the tasks alone. "label" is the number the course's list gives.
export const PRACTICALS = [
  {
    id: "1", label: "1", title: "Filters: grep, cut, tr and sed", task: `
<p>Do each of these with one command line, and check the output:</p>
<ul>
  <li>Show the lines of <code>/etc/passwd</code> that contain <code>/sbin/nologin</code>.</li>
  <li>From the output of <code>ps</code>, show only the lines that contain <code>init</code>.</li>
  <li>Show the list of GIDs (group numbers) in <code>/etc/passwd</code>.</li>
  <li>Show <code>/etc/passwd</code> with every letter from <code>a</code> to <code>f</code> changed to <code>A</code> to
    <code>F</code>. (Change only what is shown: the file itself stays as it is.)</li>
</ul>` },
  {
    id: "2", label: "2–3", title: "A network alias: eth0:0", task: `
<p>Make the alias <code>eth0:0</code>, a second address on the network card <code>eth0</code>, the Red Hat Enterprise
Linux 5 way, and check that it works:</p>
<ul>
  <li>IP address <code>172.16.0.1</code>, netmask <code>255.255.0.0</code></li>
  <li>default gateway <code>172.16.0.254</code>, DNS server <code>4.2.2.1</code></li>
  <li>It comes up at every start.</li>
</ul>` },
  {
    id: "4", label: "4", title: "A password policy for john", task: `
<p>Set these for the user <code>john</code> (make the user first), then show that they are in force:</p>
<ul>
  <li>minimum password age: 4 days; maximum password age: 15 days</li>
  <li>inactive days (after the password expires): 2</li>
  <li>the account expires 6 months from today</li>
</ul>` },
  {
    id: "5", label: "5", title: "Users and groups", task: `
<ul>
  <li>Add the users <code>Joshua</code>, <code>alex</code>, <code>dax</code>, <code>bryan</code>, <code>zak</code>,
    <code>ed</code> and <code>manager</code>, each with the password <code>123@iMs</code>.</li>
  <li>Add the groups <code>sales</code> (GID 1000), <code>HR</code> (GID 1100) and <code>web</code> (GID 1200).</li>
  <li>Joshua and alex go into sales, dax and bryan into HR, zak and ed into web, and manager into all three.</li>
  <li>Log in as each user and show with <code>id</code> that they are in the right groups.</li>
</ul>` },
  {
    id: "6", label: "6", title: "Access control lists (ACL)", task: `
<ul>
  <li>Make the groups <code>Admin</code> and <code>Web</code>, and the users <code>John</code> and <code>Jimmy</code>.</li>
  <li>Make the directory <code>/depts/tech/</code>, owned by root, with Admin as its group.</li>
  <li>With ACL entries: full permission on <code>/depts/tech/</code> for the group Web; read and execute but not write
    for John; full permission for Jimmy.</li>
</ul>` },
  {
    id: "7", label: "7", title: "Finding SUID and SGID files", task: `
<p>Find all the files under <code>/</code> that have the SUID or the SGID bit set.</p>` },
  {
    id: "8", label: "8", title: "Runlevel 3 by default", task: `
<p>Make the system start in runlevel 3 (text, multi-user) by default, and change to runlevel 3 now. Say which command
sets up the X server from runlevel 3.</p>` },
  {
    id: "9", label: "9", title: "Processes by CPU use", task: `
<p>Write a <code>ps</code> command that:</p>
<ul>
  <li>lists all processes,</li>
  <li>shows for each one its %CPU use, its process ID and the name of its command,</li>
  <li>sorts them by %CPU, highest first.</li>
</ul>` },
  {
    id: "10", label: "10", title: "SUID, SGID and the sticky bit", task: `
<p>Explain the SUID, SGID and sticky bits, each with an example. Make your examples in a directory
<code>/practice</code>, and write the explanation in Notes.</p>` },
  {
    id: "11", label: "11", title: "The bash prompt (PS1)", task: `
<ul>
  <li>Show the current value of the primary prompt string.</li>
  <li>Change the prompt to a fixed text: <code>ITIMS-&gt;</code></li>
  <li>Put the original prompt back.</li>
  <li>Put the history number, <code>\\!</code>, between the host name and the dollar sign.</li>
</ul>` },
  {
    id: "12", label: "12", title: "Packages with rpm: FTP", task: `
<ul>
  <li>Check whether the <code>ftp</code> package is installed.</li>
  <li>If it is not, install it (and <code>vsftpd</code>, the FTP server), and check again.</li>
  <li>Show the configuration files that come with the package.</li>
  <li>Make sure the FTP service starts at every start-up.</li>
</ul>
<p>The machine's CD is mounted on <code>/media/cdrom</code>.</p>` },
  {
    id: "13", label: "13", title: "Questions for rpm", task: `
<p>Answer these with rpm queries:</p>
<ul>
  <li>Which files are in the <code>initscripts</code> package?</li>
  <li>Which installed packages have <code>gnome</code> in their names?</li>
  <li>Which package provides <code>/etc/inittab</code>?</li>
</ul>` },
  {
    id: "14", label: "14", title: "A cron job", task: `
<p>Schedule a backup of <code>/home</code> at 5:00 pm every Saturday.</p>` },
  {
    id: "15", label: "15", title: "The system date", task: `
<p>Change the system's date and time to 1:00 pm, March 1990. (Afterwards, <code>hwclock -s</code> puts the right time
back.)</p>` },
  {
    id: "16", label: "16", title: "Owners and permissions", task: `
<p>Copy <code>/etc/fstab</code> to <code>/tmp</code> as <code>newfstab</code>. Its user owner is <code>Jack</code> and
its group owner <code>admin</code>. Give the owner full permission, the group read and write, and others nothing.</p>` },
  {
    id: "17", label: "17", title: "SELinux and the firewall", task: `
<p>SELinux must be in enforcing mode and the firewall must be on, and the ssh service must not be allowed through the
firewall.</p>` },
  {
    id: "18", label: "18", title: "An FTP server", task: `
<ul>
  <li>Anonymous users can download from and upload to the FTP server.</li>
  <li>The users <code>John</code> and <code>Carel</code> may not use it.</li>
  <li>It can be reached from your private network only (192.168.0.0/24), not from another network.</li>
</ul>
<p>Try it from <code>client.example.com</code> (its terminal is beside this one).</p>` },
  {
    id: "19", label: "19", title: "RAID 1", task: `
<p>Make a RAID level 1 array, <code>/dev/md0</code>, from two equal partitions of 100 MB, and mount it on
<code>/data</code>. It must be mounted at every start. Use the second disk, <code>/dev/sdb</code>.</p>` },
  {
    id: "20", label: "20", title: "LVM", task: `
<p>Make a volume group <code>volgrp</code> from two partitions of 100 MB (on <code>/dev/sdb</code>), and a logical
volume of about 40 MB in it, mounted on <code>/exam</code>. Then extend the logical volume to 80 MB.</p>` },
  {
    id: "21", label: "21", title: "A DHCP server", task: `
<p>Set up the DHCP server so that it can give IP settings to 65 computers of your network (192.168.0.0/24). Try it
from <code>client.example.com</code>.</p>` },
  {
    id: "22", label: "22", title: "NFS and autofs", task: `
<p>Share the directory <code>/share</code> over NFS, for your network only. On the client
(<code>client.example.com</code>), autofs mounts it on <code>/data/share</code> when it is used.</p>` },
  {
    id: "23", label: "23", title: "Disk quotas", task: `
<p>Set a quota on <code>/quota</code> (a partition of its own, on <code>/dev/sdb</code>) for the user <code>neo</code>,
so that this works for neo:</p>
<pre>dd if=/dev/zero of=/quota/somefile bs=1024 count=30</pre>
<p>and this fails:</p>
<pre>dd if=/dev/zero of=/quota/somefile bs=1024 count=70</pre>` },
];
