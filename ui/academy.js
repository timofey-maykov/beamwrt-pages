// Each locale contains a title and a checklist. This file needs no network access.
const topics = [
  [
    "first",
    "router",
    "status/overview",
    "1-install",
    "Первый запуск|Подключите компьютер к LAN, откройте адрес шлюза из настроек сети, после переноса настроек он может остаться прежним|На странице обзора сверьте версию, имя Wi-Fi и состояние WAN, проверьте в разделе Сеть → Интерфейсы, что выбран нужный тип подключения|В разделе Система → Управление задайте отдельный пароль администратора, сохраните резервную копию в Система → Резервное копирование и прошивка",
    "First start|Connect a computer to LAN. Open the gateway shown in its network settings. It may keep the previous address after migration.|Check firmware, Wi-Fi name and WAN on Overview. Confirm your ISP connection type in Network → Interfaces.|Set a unique administrator password under System → Administration. Save a backup under System → Backup / Flash Firmware.",
    "首次启动|用网线连接 LAN，在电脑网络设置中找到默认网关，用浏览器打开。迁移后可能沿用旧地址。|在概览中核对版本、无线网络名称和 WAN 状态。进入网络 → 接口，核对上网方式。|在系统 → 管理权设置独立管理员密码。在系统 → 备份与升级中保存配置备份。",
  ],
  [
    "usb",
    "usb",
    "system/storage",
    "storage",
    "Перенести пакеты на USB · extroot|Сохраните настройки и файлы с накопителя на компьютер, при переносе все данные на выбранном разделе будут удалены|Откройте Система → Хранилище, сверьте размер и имя свободного раздела, если на нём уже есть extroot, остановитесь и откройте SOS|Запустите перенос только на пустой раздел, дождитесь завершения и оставьте диск подключённым при перезагрузке|Проверьте по SSH командой df -h /overlay, что используется раздел USB, если видите UBI, не повторяйте перенос",
    "Move packages to USB · extroot|Back up router settings and drive contents to a computer. Migration formats the selected partition.|Open System → Storage. Match the size and name of the unused partition. If it already has extroot, stop and open SOS.|Start migration only on an empty partition. Wait for completion and leave the drive connected through reboot.|Run df -h /overlay via SSH. Check that the source is the USB partition. If you see UBI, do not repeat the migration.",
    "迁移到 USB · extroot|先把配置和磁盘数据备份到电脑。迁移会格式化所选分区。|进入系统 → 存储，核对空闲分区的名称与容量。已有 extroot 时请停止并打开 SOS。|只迁移到空分区，等待完成，重启时保持硬盘连接。|通过 SSH 执行 df -h /overlay，确认来源为 USB 分区。如果看到 UBI，不要重复迁移。",
  ],
  [
    "failover",
    "network",
    "network/network",
    "cookbook",
    "Резервный интернет · Hybrid Failover|Пока основной канал работает, установите Hybrid Failover через Дополнения, для Android проверьте наличие kmod-usb-net-cdc-ncm и kmod-usb-net-rndis в магазине|Подключите телефон по USB и включите USB-модем, В Сеть → Интерфейсы добавьте DHCP-клиент на новом USB-интерфейсе, укажите зону wan|Проверьте, что резервный интерфейс получил адрес, назначьте основной и резервный каналы в Hybrid Failover|В удобное время проверьте переключение при отключении кабеля WAN и возврат после подключения, учитывайте расход мобильного трафика",
    "Backup internet · Hybrid Failover|While online, install Hybrid Failover from Add-ons. For Android, check kmod-usb-net-cdc-ncm and kmod-usb-net-rndis in the store.|Connect your phone and enable USB tethering. In Network → Interfaces add a DHCP client on the new USB interface in the wan zone.|Check that the backup interface has an address. Assign the primary and backup links in Hybrid Failover.|When a brief outage is acceptable, unplug and reconnect WAN to check failover and recovery. Mobile data charges may apply.",
    "备用网络 · Hybrid Failover|主线路可用时从扩展安装 Hybrid Failover。安卓手机需检查商店中的 kmod-usb-net-cdc-ncm 和 kmod-usb-net-rndis。|连接手机并打开 USB 共享网络。在网络 → 接口中为新的 USB 设备添加 DHCP 客户端，防火墙区域选 wan。|确认备用接口获取了地址，在 Hybrid Failover 中指定主备线路。|在允许短暂断网时拔下再插回 WAN 网线，验证切换与恢复。注意移动流量费用。",
  ],
  [
    "mesh",
    "network",
    "network/wireless",
    "features",
    "Проверить условия для Mesh|Уточните, поддерживают ли оба узла 802.11s, В Сеть → Беспроводная сеть проверьте наличие режима Mesh Point, если такого режима нет, не меняйте пакет wpad наугад|Настраивайте узлы по кабелю, для совместимых узлов выберите один канал, одинаковые Mesh ID, шифрование SAE и ключ|Перед включением моста исключите петлю между кабелем и Mesh, В одной локальной сети оставьте один DHCP-сервер|Проверьте соседей Mesh и получение адреса на втором узле, одинаковые имена Wi-Fi на двух точках сами по себе не создают Mesh",
    "Check Mesh prerequisites|Confirm 802.11s support on both nodes. Look for Mesh Point under Network → Wireless. If missing, avoid replacing wpad blindly.|Manage nodes over Ethernet. Use the same channel, Mesh ID, SAE encryption and key on compatible radios.|Before bridging, rule out loops between Ethernet and Mesh. Keep one DHCP server on the LAN.|Verify mesh peers and address assignment on the second node. Matching Wi-Fi names alone do not form a mesh.",
    "检查 Mesh 条件|确认两个节点均支持 802.11s。在网络 → 无线中检查 Mesh Point 模式。没有此项时不要盲目替换 wpad。|使用有线连接管理节点。兼容设备应选择相同信道、Mesh ID、SAE 加密和密钥。|桥接前排除有线与 Mesh 间的环路。同一局域网只保留一个 DHCP 服务器。|检查 Mesh 邻居及第二节点的地址分配。仅设置相同 Wi-Fi 名称无法构成 Mesh。",
  ],
  [
    "schedule",
    "clock",
    "network/firewall/rules",
    "features",
    "Интернет по расписанию для ребёнка|В списке клиентов найдите устройство и проверьте, что оно использует постоянный MAC для домашней сети, проверьте время и часовой пояс на роутере|В Сеть → Межсетевой экран → Правила трафика создайте правило из LAN в WAN с MAC этого устройства, для всех протоколов и обоих семейств IP, действие REJECT|В ограничениях времени выберите дни и часы блокировки, для интервала через полночь сделайте два правила с соответствующими днями|Проверьте новое соединение на этом устройстве и на соседнем, отдельные VPN или гостевые зоны могут потребовать других правил",
    "Schedule a child’s internet access|Find the client and verify its stable MAC for this network. Check the router clock and time zone.|Under Network → Firewall → Traffic Rules add a LAN to WAN rule for that MAC, all protocols, both IP families, action REJECT.|Set blocked days and times. Split an overnight period into two rules with matching days.|Test a new connection on that device and a second client. Separate VPN or guest zones may need additional rules.",
    "为孩子的设备设置上网时段|在客户端列表确认设备在家庭网络中使用固定 MAC。核对路由器时间和时区。|在网络 → 防火墙 → 通信规则中添加 LAN 到 WAN 规则，指定该 MAC，所有协议、两种 IP 协议族，操作 REJECT。|设置禁止上网的星期和时间。跨午夜应拆成两条规则并对应各自日期。|在目标设备和其他设备上分别测试新连接。独立 VPN 或访客区域可能需要额外规则。",
  ],
  [
    "print",
    "usb",
    "services/beam-store",
    "store",
    "Подключить USB-принтер|Проверьте, установлен ли на компьютере драйвер принтера, В магазине найдите kmod-usb-printer, p910nd и luci-app-p910nd под текущую сборку|Установите совместимые пакеты и подключите принтер, В разделе служб откройте p910nd и проверьте путь к устройству, обычно /dev/usb/lp0|Включите службу только для домашней сети, на компьютере добавьте сетевой принтер по LAN-адресу роутера, протокол RAW, порт 9100 для первого экземпляра|Выберите драйвер модели и распечатайте тестовую страницу, не открывайте порт в интернет",
    "Connect a USB printer|Check that your computer has a driver for this printer. Find kmod-usb-printer, p910nd and luci-app-p910nd for this build in the store.|Install compatible packages and connect the printer. Open p910nd under Services and verify the device path, usually /dev/usb/lp0.|Enable it only on your LAN. Add a network printer on the computer using the router LAN address, RAW protocol and port 9100 for the first instance.|Select the correct printer driver and print a test page. Keep this port closed to the internet.",
    "连接 USB 打印机|确认电脑有对应驱动。在商店查找适合当前版本的 kmod-usb-printer、p910nd 和 luci-app-p910nd。|安装兼容软件包并连接打印机。在服务中打开 p910nd，核对设备路径，通常为 /dev/usb/lp0。|仅在内网启用。在电脑上按路由器 LAN 地址添加网络打印机，协议 RAW，第一个实例端口为 9100。|选择打印机驱动并打印测试页。不要将此端口开放到公网。",
  ],
  [
    "docker",
    "boxes",
    "services/be7000-docker",
    "cookbook",
    "Docker на USB|Проверьте df -h /overlay, на RC06 для пакетов нужен большой USB extroot, отдельный каталог для контейнеров не решает нехватку места под пакеты|Оставьте ещё хотя бы 1 ГиБ под данные, запустите be7000-docker setup без --yes по SSH и прочитайте план|Если места хватает, установите Docker из Дополнений и проверьте каталог данных, для первого запуска выберите один стек|Если у контейнера нет сети, проверьте диагностику be7000-docker diag, не публикуйте её вывод без проверки личных данных",
    "Docker on USB|Check df -h /overlay. On RC06 the packages need a large USB extroot. Moving container data alone will not help.|Reserve at least 1 GiB extra for data. Run be7000-docker setup without --yes via SSH and review the plan.|If there is enough space, install Docker from Add-ons and check its data path. Start with a single stack.|If networking fails, inspect be7000-docker diag. Remove personal details before sharing its output.",
    "在 USB 上使用 Docker|运行 df -h /overlay。RC06 的软件包需要较大的 USB extroot，仅移动容器数据目录无法解决空间不足。|为数据额外预留至少 1 GiB。通过 SSH 执行 be7000-docker setup，不加 --yes，查看安装计划。|空间足够时从扩展安装 Docker，核对数据目录。先启动一个应用栈。|容器无法联网时查看 be7000-docker diag。分享前请移除个人信息。",
  ],
  [
    "speed",
    "wifi",
    "network/wireless",
    "benchmarks",
    "Скорость Wi-Fi на 5 ГГц|Подключите сервер iperf3 к LAN по кабелю, на ноутбуке рядом с роутером проверьте скорость в обе стороны и запишите результат|В Сеть → Беспроводная сеть на RC06 начните с одного радио для одного быстрого клиента, ширину 160 МГц должны поддерживать клиент и выбранный канал|Для большого числа устройств сравните с режимом двух радио, после смены режима сеть ненадолго пропадёт, используйте разрешённые в вашей стране каналы|Повторите замер в том же месте, наличие MLO само по себе не доказывает передачу по обоим звеньям",
    "5 GHz Wi-Fi speed|Connect an iperf3 server by Ethernet. Test both directions on a laptop near the router and note the results.|On RC06 start with a single radio for one fast client in Network → Wireless. Both client and channel must support 160 MHz.|For many clients compare dual radio mode. Switching briefly interrupts Wi-Fi. Use channels permitted in your country.|Repeat the same test in the same spot. MLO alone does not prove that both links carry traffic.",
    "5 GHz 无线速度|用网线连接 iperf3 服务端，在路由器附近用笔记本测量并记录上下行速度。|在 RC06 的网络 → 无线中，单个高速客户端先选单射频。客户端和信道都需要支持 160 MHz。|多设备可对比双射频。切换时 Wi-Fi 会短暂中断。请使用当地允许的信道。|在同一位置重复测试。启用 MLO 并不代表两条链路同时传输。",
  ],
  [
    "queue",
    "activity",
    "network/offload",
    "features",
    "PPE, BQL и AQL|PPE ускоряет обработку совместимых потоков, BQL ограничивает очередь Ethernet по байтам, AQL ограничивает очередь Wi-Fi по времени в эфире|Сравните задержку без нагрузки и во время передачи, измерьте скорость отдельно по кабелю и Wi-Fi|В Сеть → Аппаратная разгрузка проверьте текущее и следующее состояние BQL, применение смены BQL требует перезагрузки, параметры NAT и моста оставьте прежними|Меняйте один параметр за раз и повторяйте замер, AQL работает на уровне драйвера, переключатель BQL им не управляет",
    "PPE, BQL and AQL|PPE accelerates eligible flows. BQL limits Ethernet queues by bytes and AQL limits wireless queues by airtime.|Compare latency at idle and under load. Measure wired and wireless speeds separately.|Under Network → Hardware offload check the active and pending BQL settings. Changing BQL requires a reboot. Leave NAT and bridge settings alone.|Change one setting per test. AQL works in the driver and is independent of the BQL switch.",
    "PPE、BQL 和 AQL|PPE 加速符合条件的数据流。BQL 按字节限制以太网队列，AQL 按空口时间限制无线队列。|对比空闲和负载下的延迟。分别测量有线和无线速度。|在网络 → 硬件加速中检查 BQL 当前及待生效状态。更改 BQL 需重启，保持 NAT 和网桥设置不变。|每次只改一项并重新测试。AQL 由驱动控制，与 BQL 开关无关。",
  ],
];
const rescue = [
  [
    "boot",
    "clock",
    "boot",
    "3-rollback-and-problems",
    "Мигает белый индикатор|Если идёт запись прошивки, не отключайте питание и USB, по одному индикатору не понять, завис ли роутер|После завершения обновления проверьте LAN и Wi-Fi, адрес шлюза и доступность LuCI, если адрес появился, проверьте версию и время работы|Если роутер загрузился повторно, сохраните вывод be7000-last-crash через SSH, не публикуйте полный лог без проверки|Если связи нет ни по кабелю, ни по Wi-Fi, остановитесь, запишите, как мигал индикатор и какая версия стояла раньше, не запускайте повторную прошивку",
    "White LED keeps blinking|Do not disconnect power or USB during a firmware write. The LED alone does not prove a hang.|After the upgrade, check LAN, Wi-Fi, gateway address and LuCI access. If reachable, check version and uptime.|After a spontaneous reboot save be7000-last-crash output over SSH. Review before sharing.|If both connections fail, stop. Note the LED sequence and previous version. Do not flash again.",
    "白灯一直闪烁|写入固件时不要断电或拔下 USB。仅凭灯光无法判断是否卡死。|升级完成后检查有线、无线、网关地址和 LuCI。若能连接，查看版本和运行时间。|意外重启后通过 SSH 保存 be7000-last-crash 的输出，分享前检查隐私。|有线和无线均无响应时请停止操作，记录灯光顺序和旧版本，不要再次刷机。",
  ],
  [
    "wan",
    "globe",
    "usb",
    "cookbook",
    "После обновления нет интернета|Подключитесь к LAN, если изменились сразу имя Wi-Fi и настройки провайдера, сначала проверьте USB extroot|В Сеть → Интерфейсы сверьте протокол WAN с данными провайдера, при PPPoE посмотрите сообщение об ошибке, пароль никому не отправляйте|Если адрес есть, в диагностике сравните доступ к внешнему IP и разрешение имени, при рабочем IP и ошибке имени проверьте DNS и состояние Hybrid Failover",
    "No internet after upgrade|Use LAN. If both Wi-Fi and ISP settings changed, check USB extroot first.|In Network → Interfaces verify the ISP protocol. Read any PPPoE error without sharing credentials.|With an assigned address compare external IP reachability and name resolution in Diagnostics. If only names fail, check DNS and Hybrid Failover.",
    "升级后无法上网|连接 LAN。若 Wi-Fi 名称和上网配置同时变化，先检查 USB extroot。|进入网络 → 接口，核对运营商协议。记录 PPPoE 错误，不要分享密码。|获取地址后在诊断中对比外部 IP 连通性和域名解析。仅解析失败时检查 DNS 与 Hybrid Failover。",
  ],
  [
    "luci",
    "monitor",
    "boot",
    "3-rollback-and-problems",
    "Не открывается LuCI|Подключитесь к LAN напрямую, включите автоматическое получение IP и найдите основной шлюз в свойствах соединения|Откройте адрес шлюза в приватном окне, после переноса это может быть прежний адрес, проверьте, что вы подключены к нужному роутеру|Если SSH работает, проверьте ubus call system board и logread -e uhttpd, при ошибке ubus сохраните текст, не делайте сброс ради входа",
    "LuCI will not open|Connect directly to LAN, enable automatic IP assignment and check the default gateway.|Open the gateway in a private window. Migration may preserve the old address. Verify you are on the correct router.|If SSH works check ubus call system board and logread -e uhttpd. Save any ubus error. Avoid factory reset to regain access.",
    "无法打开 LuCI|直接接入 LAN，启用自动获取 IP 并查看默认网关。|在隐私窗口打开网关。迁移可能保留旧地址，请确认连接的是正确路由器。|若 SSH 可用，检查 ubus call system board 和 logread -e uhttpd。保存 ubus 错误，不要为登录而恢复出厂设置。",
  ],
  [
    "wifi",
    "wifi-off",
    "wifi",
    "cookbook",
    "Пропал Wi-Fi|По кабелю откройте Сеть → Беспроводная сеть, проверьте состояние каждого диапазона, имя сети и страну|После смены режима 5 ГГц дождитесь перезапуска радио, на DFS-канале дождитесь окончания проверки эфира|Если 2,4 ГГц работает, а 5 ГГц нет, сохраните журнал загрузки радио командой logread -e ath12k, если слетели все настройки, проверьте extroot",
    "Wi-Fi disappeared|Use Ethernet to open Network → Wireless. Check each band, SSID and country.|Wait for the 5 GHz radio to restart after mode changes. On DFS channels wait for the channel check to complete.|If only 5 GHz fails, save radio logs with logread -e ath12k. If all settings disappeared, check extroot.",
    "Wi-Fi 消失|使用网线打开网络 → 无线，检查各频段、网络名称和国家设置。|更改模式后等待 5 GHz 射频重启。DFS 信道还需等待信道检测完成。|仅 5 GHz 故障时用 logread -e ath12k 保存日志。所有设置丢失时检查 extroot。",
  ],
  [
    "usb",
    "usb",
    "usb",
    "storage",
    "Не подключился extroot|Не форматируйте накопитель, не запускайте повторный перенос и не вынимайте диск на работающем роутере|Посмотрите, что подключено, командой df -h /overlay, если вместо ожидаемого USB виден UBI, настройки могли остаться на диске|Сравните block info и mount с ожидаемым разделом, если диск виден, сохраните logread -e be7000-romsync, при незавершённом сбросе не создавайте второе задание",
    "Extroot did not mount|Do not format, repeat migration or unplug the drive while powered on.|Check df -h /overlay. If UBI appears instead of the expected USB drive, settings may still be on disk.|Compare block info and mount with the expected partition. If present, save logread -e be7000-romsync. Do not queue another job during a pending reset.",
    "extroot 未挂载|切勿格式化、重复迁移或在运行时拔掉磁盘。|执行 df -h /overlay。如果预期 USB 却看到 UBI，设置可能仍在磁盘。|通过 block info 和 mount 核对分区。检测到磁盘时保存 logread -e be7000-romsync。重置待完成时不要创建新任务。",
  ],
  [
    "rollback",
    "rotate-ccw",
    "crash",
    "3-rollback-and-problems",
    "Вернулась старая прошивка|Запишите текущую версию и адрес шлюза, на заводской разметке RC06 проверьте активный слот в Система → Слоты, если доступна Beam WRT|Не меняйте загрузочные флаги и не стирайте рабочий слот, сохраните журнал до следующего запуска|Если используется один слот, проверьте загрузчик и разметку, не применяйте инструкции переключения слотов",
    "Previous firmware returned|Note the version and gateway. On a stock RC06 layout check System → Slots if Beam WRT is available.|Keep boot flags and the working slot intact. Save logs before rebooting again.|On single-slot devices verify the loader and layout. Do not follow slot switching instructions.",
    "回到旧固件|记录版本和网关。RC06 原厂布局且可进入 Beam WRT 时，查看系统 → 插槽。|不要修改启动标记或清除可用插槽。再次重启前保存日志。|单槽设备请确认引导程序及分区，不要按双槽教程切换。",
  ],
  [
    "stock",
    "layers",
    "boot",
    "3-rollback-and-problems",
    "Вернуться на заводскую прошивку|Проверьте заводской загрузчик и два слота RC06, при неизвестной разметке или QWRT остановитесь|Сохраните резервную копию, В Система → Слоты проверьте содержимое соседнего слота, если там /overlay или другая Beam WRT, переключение не вернёт сток|Только при подтверждённой заводской прошивке во втором слоте используйте штатный выбор основного слота в LuCI, при перезагрузке пропадёт связь и вернутся настройки стока",
    "Return to stock firmware|Verify the factory bootloader and two slots on RC06. Stop for QWRT or unknown layouts.|Back up settings. Inspect the other slot under System → Slots. Switching to /overlay or another Beam WRT cannot restore stock.|Only with confirmed stock firmware in the other slot use LuCI’s primary slot selector. Reboot interrupts connectivity and restores stock settings.",
    "恢复原厂固件|确认 RC06 使用原厂引导程序和双槽。QWRT 或未知布局请停止。|备份设置，在系统 → 插槽检查另一槽位。若存放 /overlay 或其他 Beam WRT，切换无法恢复原厂。|仅当另一槽位确定为原厂固件时，才通过 LuCI 选择主槽。重启会中断连接并恢复原厂设置。",
  ],
  [
    "loader",
    "hard-drive",
    "boot",
    "qwrt-install",
    "Сторонний загрузчик или QWRT|На RC06 сохраните cat /proc/mtd, это проверка размеров, по ней нельзя определить загрузчик|Один rootfs 05000000 и отдельный overlay 01c00000 соответствуют известной схеме 80 + 28 МиБ, для rootfs 06f00000 действуют отдельные ограничения|Не переключайте слоты, если система не загружается, используйте справку именно вашего загрузчика, до проверки модели, разметки и формата образа ничего не записывайте",
    "Custom bootloader or QWRT|On RC06 save cat /proc/mtd. Sizes alone cannot identify the bootloader.|One rootfs 05000000 plus overlay 01c00000 matches the known 80 + 28 MiB layout. A 06f00000 rootfs has separate restrictions.|Do not switch slots. If boot fails, consult the specific loader’s recovery guide. Do not write anything before checking the model, layout and image format.",
    "第三方引导程序或 QWRT|在 RC06 保存 cat /proc/mtd 的结果。仅凭分区大小无法判断引导程序。|单个 rootfs 05000000 加独立 overlay 01c00000 对应已知 80 + 28 MiB 布局。06f00000 的 rootfs 有单独限制。|不要切换槽位。无法启动时请查阅对应引导程序的恢复指南。核实机型、布局和镜像格式前不要写入。",
  ],
];
export function lessons(route, t) {
  return (route === "sos" ? rescue : topics).map(
    ([id, icon, target, doc, ...lang]) => {
      const [title, ...steps] = t(...lang).split("|");
      return { id, icon, target, doc, title, steps };
    },
  );
}
export function render(root, { t, route, args, device, icon }) {
  const sos = route === "sos",
    rows = lessons(route, t);
  root.classList.add("academy");
  if (device.id !== "rc06") {
    root.innerHTML = `Инструкции для вашей модели`;
    return;
  }
  const current = rows.find((r) => r.id === args[0]);
  const note = t(
    "Сохраните инструкцию в PDF через меню печати, для перехода по ссылкам может понадобиться интернет",
    "Save these steps as PDF from Print. Linked pages may need internet access.",
    "可通过打印菜单将步骤保存为 PDF。打开链接可能需要联网。",
  );
  const print = `<button type="button" class="btn ac-print">${t("Печать или PDF", "Print or PDF", "打印或保存为 PDF")}</button>`;
  const nav = `<div class="ac-nav"><a class="btn" href="#${current ? route : sos ? "learn" : "sos"}">${current ? t("Все темы", "All topics", "全部主题") : sos ? t("Инструкции", "Guides", "指南") : "SOS"}</a>${print}</div>`;
  const section = ({ title, steps }) =>
    `<article><h2>${title}</h2><ol>${steps.map((x) => "<li>" + x + "</li>").join("")}</ol></article>`;
  if (!current) {
    const label = t("Поиск по шагам", "Search all steps", "搜索所有步骤");
    root.innerHTML = `${nav}<p class="ac-lead">${sos ? t("Выберите проблему, пока идёт запись прошивки, не сбрасывайте настройки и не отключайте питание", "Choose a symptom. Avoid resets and keep power connected during writes.", "选择故障。写入时请勿断电或重置。") : t("Выберите задачу и попробуйте выполнить шаги в демо LuCI", "Choose a task, follow the steps and explore the settings in the LuCI demo.", "选择任务，按步骤操作，并在 LuCI 演示中体验设置。")}</p>
 <label class="ac-query">${icon("search")}<input type="search" aria-label="${label}" placeholder="${label}"></label>
 <div class="ac-cards">${rows.map((r) => `<a href="#${route}/${r.id}"><span>${icon(r.icon)}</span><strong>${r.title}</strong>${icon("chevron-right")}</a>`).join("")}</div>
 <p class="ac-empty" role="status" hidden>${t("Нет совпадений, попробуйте другое слово", "No matches. Try another word.", "未找到结果，请尝试其他关键词。")}</p><p class="ac-note">${note}</p><div class="ac-paper">${rows.map(section).join("")}</div>`;
    const cards = [...root.querySelectorAll(".ac-cards a")];
    root.querySelector("input").oninput = (e) => {
      const words = e.target.value.trim().toLowerCase().split(/\s+/);
      rows.forEach(
        (r, i) =>
          (cards[i].hidden = !words.every((w) =>
            [r.id, r.title, ...r.steps].join(" ").toLowerCase().includes(w),
          )),
      );
      root.querySelector(".ac-empty").hidden = cards.some((a) => !a.hidden);
    };
  } else {
    const { id, target, doc, title, steps } = current;
    root.innerHTML = `${nav}<div class="ac-step"><div>
 <h2>${title}</h2>
 <div class="ac-meter"><progress max="${steps.length}" value="0"></progress><output aria-live="polite"></output></div>
 ${steps.map((text, i) => `<label><input type="checkbox"><span>${i + 1}. ${text}</span></label>`).join("")}
 <button type="button" class="ac-clear">${t("Снять отметки", "Clear checkmarks", "清除勾选")}</button></div>
 <aside><h3>${sos ? t("Дальше", "Next steps", "下一步") : t("Попробуйте в LuCI", "Try in LuCI", "体验 LuCI")}</h3>
 ${sos ? `<a class="btn primary" href="#help/${target}">${t("Диагностика", "Diagnostics", "诊断")}</a>` : device.demo ? ["Arrakis", "Nimbus"].map((name) => `<a class="btn" href="#demo/${name.toLowerCase()}/admin/${target}">${icon("play")}${name}</a>`).join("") : ""}
 <a class="btn" href="#docs/${doc}">${t("Документация", "Documentation", "文档")}</a>
 ${id === "usb" ? `<a class="btn" href="#${sos ? "learn" : "sos"}/usb">${sos ? t("Настройка USB", "USB setup", "USB 设置") : "SOS · USB"}</a>` : ""}
 <p class="ac-note">${note}</p></aside></div>`;
    const boxes = [...root.querySelectorAll("input")],
      key = ["beam-guide", device.id, device.version, route, id].join(".");
    try {
      const saved = sessionStorage.getItem(key);
      boxes.forEach((box, i) => (box.checked = saved?.[i] === "1"));
    } catch {}
    function update() {
      const count = boxes.filter((b) => b.checked).length;
      root.querySelector("progress").value = count;
      root.querySelector("output").textContent = count + " / " + steps.length;
      root.querySelector(".ac-clear").disabled = !count;
      try {
        sessionStorage.setItem(
          key,
          boxes.map((b) => Number(b.checked)).join(""),
        );
      } catch {}
    }
    boxes.forEach((box) => (box.onchange = update));
    root.querySelector(".ac-clear").onclick = () => {
      boxes.forEach((b) => (b.checked = false));
      update();
    };
    update();
  }
  root.querySelector(".ac-print").onclick = () => window.print();
}
