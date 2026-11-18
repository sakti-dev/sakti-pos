# 2026-11-19 04:03:13 by RouterOS 7.25.1
# software id = YSQB-G4XX
#
# model = RB750r2
# serial number = 67D2089334D2
/interface list
add comment=defconf name=WAN
add comment=defconf name=LAN
/ip firewall connection tracking
set udp-timeout=10s
/ip neighbor discovery-settings
set discover-interface-list=LAN
/ip settings
set max-neighbor-entries=8192
/ipv6 settings
set max-neighbor-entries=8192
/interface lte apn
set [ find default=yes ] ip-type=ipv4 use-network-apn=no
/interface wireless security-profiles
set [ find default=yes ] supplicant-identity=MikroTik
/ip dhcp-server network
add address=192.168.1.0/24 comment=defconf dns-server=192.168.1.1 gateway=\
    192.168.1.1
/ip dns static
add address=192.168.1.1 name=router.lan type=A
add address-list=umkm-portal comment="portal umkm" forward-to=1.1.1.1 \
    match-subdomain=yes name=hotspot.hieka.id type=FWD
/ip firewall address-list
add address=8.8.8.8 comment="Google DNS" list=public_doh_servers
add address=8.8.4.4 comment="Google DNS" list=public_doh_servers
add address=1.1.1.1 comment="Cloudflare DNS" list=public_doh_servers
add address=1.0.0.1 comment="Cloudflare DNS" list=public_doh_servers
add address=9.9.9.9 comment="Quad9 DNS" list=public_doh_servers
add address=149.112.112.112 comment="Quad9 DNS" list=public_doh_servers
add address=104.21.55.224 comment="portal baseline static 1" list=umkm-portal
add address=172.67.173.200 comment="portal baseline static 2" list=\
    umkm-portal
/ip ipsec profile
set [ find default=yes ] dpd-interval=2m dpd-maximum-failures=5
/ip pool
add name=default-dhcp ranges=192.168.1.6-192.168.1.254
/ip ssh
set known-hosts-validation=no
/ip service
set www available-from=10.2.18.0/24
set www-ssl certificate=rest-ssl disabled=no port=8443
/ip hotspot user profile
add name=voucher_user rate-limit="6M/20M 40M/90M 3M/6M 32/32 8 2M/4M"
/ip hotspot profile
set [ find default=yes ] html-directory=hotspot
add html-directory=flash/hotspot login-by=cookie,http-chap,http-pap name=\
    hsprof
/interface bridge
add admin-mac=CC:2D:E0:63:31:76 auto-mac=no comment=defconf name=bridge \
    port-cost-mode=short
/interface ethernet
set [ find default-name=ether2 ] auto-negotiation=no
/interface pppoe-client
add add-default-route=yes comment="XL Home utama" disabled=no interface=\
    ether1 name=pppoe-xl use-peer-dns=yes user=3217066003469@xl.co.id
/interface sstp-client
add comment=warmindotitiktemu@tunnel.id connect-to=sin18.tunnel.id disabled=\
    no name=vpn-remote-sstp-warmindotitiktemu user=warmindotitiktemu
/interface list member
add comment=defconf interface=bridge list=LAN
add comment=defconf interface=ether1 list=WAN
add interface=vpn-remote-sstp-warmindotitiktemu list=LAN
add comment="mgment sementara dari hAP" interface=ether1 list=LAN
add interface=pppoe-xl list=WAN
add interface=ether2 list=WAN
/interface ovpn-server server
add auth=sha1,md5 mac-address=FE:51:57:0C:C3:AB name=ovpn-server1
/ip address
add address=192.168.1.1/24 comment=defconf interface=bridge network=\
    192.168.1.0
/ip dhcp-client
add comment="wan warung (Biznet)" default-route-distance=2 interface=ether2 \
    name=client1
/ip dhcp-server
add address-pool=default-dhcp interface=bridge lease-time=10m name=defconf
/ip dhcp-server lease
add address=192.168.1.2 client-id=1:58:d9:d5:57:c7:50 mac-address=\
    58:D9:D5:57:C7:50 server=defconf
/ip dns
set allow-remote-requests=yes servers=1.1.1.1@main
/ip firewall filter
add action=passthrough chain=unused-hs-chain comment=\
    "place hotspot rules here" disabled=yes
add action=accept chain=input comment=\
    "defconf: accept established,related,untracked" connection-state=\
    established,related,untracked
add action=drop chain=input comment="defconf: drop invalid" connection-state=\
    invalid
add action=accept chain=input comment="defconf: accept ICMP" protocol=icmp
add action=accept chain=input comment="mgmnt dari hAP" src-address=\
    192.168.1.0/24
add action=drop chain=input comment="defconf: drop all not coming from LAN" \
    in-interface-list=!LAN
add action=accept chain=forward comment="captive: allow portal pre-auth" \
    dst-address-list=umkm-portal src-address=192.168.10.0/24
add action=accept chain=forward comment=\
    "captive: allow public resolvers pre-auth" dst-address-list=\
    public_doh_servers src-address=192.168.10.0/24
add action=drop chain=forward comment="captive: default-deny unauth" hotspot=\
    !auth src-address=192.168.10.0/24
add action=accept chain=forward comment="defconf: accept in ipsec policy" \
    ipsec-policy=in,ipsec
add action=accept chain=forward comment="defconf: accept out ipsec policy" \
    ipsec-policy=out,ipsec
add action=fasttrack-connection chain=forward comment="defconf: fasttrack" \
    connection-state=established,related dst-address=!192.168.10.0/24 \
    src-address=!192.168.10.0/24
add action=accept chain=forward comment=\
    "defconf: accept established,related, untracked" connection-state=\
    established,related,untracked
add action=drop chain=forward comment="defconf: drop invalid" \
    connection-state=invalid
add action=drop chain=forward comment=\
    "defconf:  drop all from WAN not DSTNATed" connection-nat-state=!dstnat \
    connection-state=new in-interface-list=WAN
/ip firewall nat
add action=passthrough chain=unused-hs-chain comment=\
    "place hotspot rules here" disabled=yes
add action=masquerade chain=srcnat comment="defconf: masquerade" \
    ipsec-policy=out,none out-interface-list=WAN
add action=redirect chain=dstnat comment="paksa dns ke router" dst-port=53 \
    in-interface=bridge protocol=udp to-ports=53
add action=redirect chain=dstnat comment="paksa dns ke router" dst-port=53 \
    in-interface=bridge protocol=tcp to-ports=53
/ip hotspot user
add limit-uptime=1h name=uf942a1c1 profile=voucher_user
add limit-uptime=1h name=ufae40fcb profile=voucher_user
add limit-uptime=1h name=u73a9d40c profile=voucher_user
add limit-uptime=1h name=u9c6439f9 profile=voucher_user
add limit-uptime=1h name=u67d85cc5 profile=voucher_user
add limit-uptime=1h name=u37d2a240 profile=voucher_user
add limit-uptime=3h name=u24ad08df profile=voucher_user
add limit-uptime=1h name=u28e1e35a profile=voucher_user
add limit-uptime=1h name=u1ae9d789 profile=voucher_user
add limit-uptime=1h name=u5d8af286 profile=voucher_user
add limit-uptime=3h name=uaba285ae profile=voucher_user
add limit-uptime=3h name=ua612f98c profile=voucher_user
add limit-uptime=3h name=uc6611d8f profile=voucher_user
add limit-uptime=3h name=u606cfc83 profile=voucher_user
add limit-uptime=3h name=udecdb1ab profile=voucher_user
add limit-uptime=3h name=u2d189cca profile=voucher_user
add limit-uptime=3h name=u8a3d4e8a profile=voucher_user
add limit-uptime=3h name=ub00848dc profile=voucher_user
/routing bfd configuration
add disabled=no interfaces=all min-rx=200ms min-tx=200ms multiplier=5
/system clock
set time-zone-name=Asia/Jakarta
/system identity
set name=warmindo
/system package update
set channel=testing
/tool mac-server
set allowed-interface-list=LAN
/tool mac-server mac-winbox
set allowed-interface-list=LAN
/tool romon
set enabled=yes
/user group
add name=apiw policy="read,write,api,rest-api,!local,!telnet,!ssh,!ftp,!reboot\
    ,!policy,!test,!winbox,!password,!web,!sniff,!sensitive,!romon"
/interface bridge port
add bridge=bridge comment=defconf ingress-filtering=no interface=ether3 \
    internal-path-cost=10 path-cost=10
add bridge=bridge comment=defconf ingress-filtering=no interface=ether4 \
    internal-path-cost=10 path-cost=10
add bridge=bridge comment=defconf ingress-filtering=no interface=ether5 \
    internal-path-cost=10 path-cost=10
/ip hotspot
add disabled=no interface=bridge name=hotspot1 profile=hsprof
/ip hotspot walled-garden
add comment="place hotspot rules here" disabled=yes
add dst-host=hotspot.hieka.id
add dst-host=*.hieka.id
/ip hotspot walled-garden ip
add action=accept comment="portal umkm" disabled=no dst-address-list=\
    umkm-portal
add action=accept comment=gateway disabled=no dst-address=192.168.1.1
add action=accept comment="resolver publik utk custom DNS" disabled=no \
    dst-address-list=public_doh_servers










interrupted
78


Welcome back!
