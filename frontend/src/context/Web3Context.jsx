import React, {
  createContext,
  useContext,
  useState,
  useEffect,
  useCallback,
  useMemo,
  useRef,
} from "react";
import { ethers } from "ethers";
import contractArtifact from "../contracts/SecureToken.json";
import { api, hasSession, setSession } from "../utils/api";
import { parseWeb3Error } from "../utils/format";
import { indexTransferActors } from "../utils/history";

const Web3Context = createContext(null);

const STORAGE_CONTACTS_KEY = "securetoken_address_book";
const contactKey = address => [STORAGE_CONTACTS_KEY, contractArtifact.chainId,
  contractArtifact.address.toLowerCase(), address.toLowerCase()].join(":");
function loadJsonStorage(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

export function Web3Provider({ children }) {
  const [generation, setGeneration] = useState(0);
  const reset = useCallback(() => setGeneration(value => value + 1), []);
  return <WalletSession key={generation} reset={reset}>{children}</WalletSession>;
}

function WalletSession({ children, reset }) {
  const [restoring, setRestoring] = useState(hasSession);
  const [refreshError, setRefreshError] = useState("");
  const [localAccounts, setLocalAccounts] = useState([]); // [{ index, address, label }]
  const [account, setAccount] = useState("");
  const [chainId, setChainId] = useState(null);
  const [provider, setProvider] = useState(null);
  const [contract, setContract] = useState(null);
  const contractAddress = contractArtifact.address;
  const [contractDeployed, setContractDeployed] = useState(false);

  const [isRefreshing, setIsRefreshing] = useState(false);
  const [toast, setToast] = useState(null);

  const [currentUser, setCurrentUser] = useState(null);

  // User Address Book (custom wallet names saved in localStorage)
  const [customContacts, setCustomContacts] = useState({});
  // Off-chain freeze notes (privacy-safe: kept off-chain while contract stores reasonCode 1-4)
  const [offchainFreezeNotes, setOffchainFreezeNotes] = useState({});

  // Built-in Blockchain Explorer modal state
  const [explorerTx, setExplorerTx] = useState(null);

  // On-chain state
  const [tokenInfo, setTokenInfo] = useState({
    name: "Secure Token",
    symbol: "SEC",
    decimals: 18,
    totalSupply: 0n,
    maxSupply: 10_000_000n * 10n ** 18n,
    owner: "",
    pendingOwner: "",
    paused: false,
  });

  const [chainRoles, setUserRoles] = useState({
    isOwner: false,
    isMinter: false,
    isFreezer: false,
    isPauser: false,
    hasAnyAdminRole: false,
    isPendingOwner: false,
  });

  const [roleHashes, setRoleHashes] = useState({
    MINTER_ROLE: "",
    FREEZER_ROLE: "",
    PAUSER_ROLE: "",
  });

  const [roleMembers, setRoleMembers] = useState({
    MINTER_ROLE: [],
    FREEZER_ROLE: [],
    PAUSER_ROLE: [],
  });

  const [userState, setUserState] = useState({
    balance: 0n,
    ethBalance: 0n,
    isFrozen: false,
    freezeReasonCode: 0,
    freezeReason: "",
    frozenAt: 0,
  });

  const [frozenAccounts, setFrozenAccounts] = useState([]);
  const [holders, setHolders] = useState([]);
  const [activeWalletsCount, setActiveWalletsCount] = useState(0);
  const [transfers, setTransfers] = useState([]);
  const [freezeHistory, setFreezeHistory] = useState([]);
  const [adminLogs, setAdminLogs] = useState([]);

  const toastTimerRef = useRef(null);

  const showToast = useCallback((type, title, message, duration = 5000) => {
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    setToast({ type, title, message });
    if (type !== "loading" && duration > 0) {
      toastTimerRef.current = setTimeout(() => setToast(null), duration);
    }
  }, []);

  const clearToast = useCallback(() => {
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    setToast(null);
  }, []);

  const userRoles = currentUser?.admin ? chainRoles : {
    isOwner: false, isMinter: false, isFreezer: false, isPauser: false,
    hasAnyAdminRole: false, isPendingOwner: false,
  };
  const isAdmin = userRoles.isOwner || userRoles.hasAnyAdminRole;

  // =========================================================================
  // ADDRESS BOOK (Tên User tìm kiếm được)
  // =========================================================================
  const saveContactName = useCallback(
    (address, name) => {
      const trimmedAddr = (address || "").trim();
      const trimmedName = (name || "").trim();
      if (!ethers.isAddress(trimmedAddr)) {
        showToast("error", "Địa chỉ không hợp lệ", "Vui lòng nhập địa chỉ ví hợp lệ (0x...).");
        return false;
      }
      const key = trimmedAddr.toLowerCase();
      setCustomContacts((prev) => {
        const next = { ...prev };
        if (!trimmedName) {
          delete next[key];
        } else {
          next[key] = trimmedName;
        }
        localStorage.setItem(contactKey(account), JSON.stringify(next));
        return next;
      });
      showToast(
        "success",
        trimmedName ? "Đã lưu tên User" : "Đã xóa tên tùy chỉnh",
        trimmedName ? `${trimmedName} (${trimmedAddr.slice(0, 10)}...)` : trimmedAddr
      );
      return true;
    },
    [showToast, account]
  );

  const getAddressLabel = useCallback(
    (address) => {
      if (!address) return "";
      const lower = address.toLowerCase();
      if (customContacts[lower]) return customContacts[lower];
      const localMatch = localAccounts.find((a) => a.address.toLowerCase() === lower);
      if (localMatch) return localMatch.label;
      if (tokenInfo.owner && tokenInfo.owner.toLowerCase() === lower) {
        return "Admin (Owner)";
      }
      return "";
    },
    [customContacts, localAccounts, tokenInfo.owner]
  );

  // Unified searchable directory of known users
  const addressBook = useMemo(() => {
    const map = new Map();

    // 1. Local accounts first
    localAccounts.forEach((acc) => {
      const lower = acc.address.toLowerCase();
      map.set(lower, {
        address: acc.address,
        name: customContacts[lower] || acc.label,
        isCustom: Boolean(customContacts[lower]),
        tag: acc.index === 0 ? "Admin" : "Local",
      });
    });

    // 2. Custom contacts saved by user
    Object.entries(customContacts).forEach(([lower, name]) => {
      if (!map.has(lower)) {
        map.set(lower, {
          address: ethers.getAddress(lower),
          name,
          isCustom: true,
          tag: "Danh bạ",
        });
      }
    });

    // 3. On-chain holders not already in map
    holders.forEach((h) => {
      const lower = h.address.toLowerCase();
      if (!map.has(lower)) {
        const isOwnerAddr =
          tokenInfo.owner && tokenInfo.owner.toLowerCase() === lower;
        map.set(lower, {
          address: h.address,
          name: isOwnerAddr ? "Admin (Owner)" : `Holder ${h.address.slice(0, 6)}`,
          isCustom: false,
          tag: isOwnerAddr ? "Owner" : "Holder",
        });
      }
    });

    return Array.from(map.values());
  }, [localAccounts, customContacts, holders, tokenInfo.owner]);

  // =========================================================================
  // BLOCKCHAIN EXPLORER MODAL HELPER
  // =========================================================================
  const openTxExplorer = useCallback(
    async (txData) => {
      if (!txData?.txHash) {
        if (txData?.requestId) setExplorerTx({ ...txData, loadingReceipt: false, receipt: null });
        return;
      }
      setExplorerTx({ ...txData, loadingReceipt: true, receipt: null });
      if (!provider) {
        setExplorerTx({ ...txData, loadingReceipt: false, receipt: null });
        return;
      }
      try {
        const receipt = await provider.getTransactionReceipt(txData.txHash);
        const block = receipt && !txData.timestamp
          ? await provider.getBlock(receipt.blockNumber).catch(() => null) : null;
        setExplorerTx(current => current?.txHash !== txData.txHash ? current : ({
          ...current,
          timestamp: current.timestamp || block?.timestamp,
          loadingReceipt: false,
          receipt: receipt
            ? {
                status: receipt.status === 1 ? "Success" : receipt.status === 0 ? "Failed" : "Unknown",
                blockNumber: receipt.blockNumber,
                gasUsed: receipt.gasUsed?.toString() || "0",
                from: receipt.from || txData.from,
                to: receipt.to || txData.to,
              }
            : null,
        }));
      } catch {
        setExplorerTx(current => current?.txHash !== txData.txHash ? current :
          { ...current, loadingReceipt: false, receipt: null });
      }
    },
    [provider]
  );

  const closeTxExplorer = useCallback(() => setExplorerTx(null), []);

  // =========================================================================
  // FETCH ALL ON-CHAIN DATA (Event-driven Frozen List + Roles + Analytics)
  // =========================================================================
  const refreshData = useCallback(
    async (overrideContract, overrideProvider, overrideAccount, overrideAddress) => {
      const activeProvider = overrideProvider || provider;
      const activeAccount = overrideAccount || account;
      const targetAddress = overrideAddress || contractAddress || contractArtifact.address;

      if (!activeProvider || !targetAddress || !ethers.isAddress(targetAddress)) {
        setContractDeployed(false);
        return;
      }

      setIsRefreshing(true);
      try {
        const code = await activeProvider.getCode(targetAddress);
        if (!code || code === "0x") {
          setContractDeployed(false);
          setIsRefreshing(false);
          return;
        }

        const activeContract =
          overrideContract ||
          contract ||
          new ethers.Contract(targetAddress, contractArtifact.abi, activeProvider);

        const [
          name,
          symbol,
          decimals,
          totalSupply,
          maxSupply,
          owner,
          pendingOwner,
          paused,
          minterRoleHash,
          freezerRoleHash,
          pauserRoleHash,
        ] = await Promise.all([
          activeContract.name(),
          activeContract.symbol(),
          activeContract.decimals(),
          activeContract.totalSupply(),
          activeContract.MAX_SUPPLY().catch(() => 10_000_000n * 10n ** 18n),
          activeContract.owner(),
          activeContract.pendingOwner().catch(() => ethers.ZeroAddress),
          activeContract.paused(),
          activeContract.MINTER_ROLE().catch(() => ""),
          activeContract.FREEZER_ROLE().catch(() => ""),
          activeContract.PAUSER_ROLE().catch(() => ""),
        ]);

        setTokenInfo({
          name,
          symbol,
          decimals: Number(decimals),
          totalSupply,
          maxSupply,
          owner,
          pendingOwner,
          paused,
        });

        setRoleHashes({
          MINTER_ROLE: minterRoleHash,
          FREEZER_ROLE: freezerRoleHash,
          PAUSER_ROLE: pauserRoleHash,
        });

        // Current connected account state & roles
        if (activeAccount) {
          const [
            balance,
            ethBalance,
            frozen,
            reasonCode,
            reason,
            frozenTimestamp,
            hasMinter,
            hasFreezer,
            hasPauser,
            hasRoleAdmin,
          ] = await Promise.all([
            activeContract.balanceOf(activeAccount),
            activeProvider.getBalance(activeAccount),
            activeContract.isFrozen(activeAccount),
            activeContract.freezeReasonCode(activeAccount).catch(() => 0n),
            activeContract.freezeReason(activeAccount).catch(() => ""),
            activeContract.frozenAt(activeAccount).catch(() => 0n),
            minterRoleHash
              ? activeContract.hasRole(minterRoleHash, activeAccount).catch(() => false)
              : false,
            freezerRoleHash
              ? activeContract.hasRole(freezerRoleHash, activeAccount).catch(() => false)
              : false,
            pauserRoleHash
              ? activeContract.hasRole(pauserRoleHash, activeAccount).catch(() => false)
              : false,
            activeContract.hasRole(ethers.ZeroHash, activeAccount),
          ]);

          const isOwnerNow =
            Boolean(owner) && activeAccount.toLowerCase() === owner.toLowerCase();
          const isPendingNow =
            Boolean(pendingOwner) &&
            pendingOwner !== ethers.ZeroAddress &&
            activeAccount.toLowerCase() === pendingOwner.toLowerCase();

          setUserRoles({
            isOwner: isOwnerNow,
            isRoleAdmin: Boolean(hasRoleAdmin),
            isMinter: isOwnerNow || Boolean(hasMinter),
            isFreezer: isOwnerNow || Boolean(hasFreezer),
            isPauser: isOwnerNow || Boolean(hasPauser),
            hasAnyAdminRole:
              isOwnerNow || hasRoleAdmin || Boolean(hasMinter) || Boolean(hasFreezer) || Boolean(hasPauser),
            isPendingOwner: isPendingNow,
          });

          setUserState({
            balance,
            ethBalance,
            isFrozen: frozen,
            freezeReasonCode: Number(reasonCode),
            freezeReason: reason,
            frozenAt: Number(frozenTimestamp),
          });
        }

        // Query on-chain events
        const [
          transferEvents,
          frozenEvents,
          unfrozenEvents,
          mintedEvents,
          pausedEvents,
          unpausedEvents,
          roleGrantedEvents,
          roleRevokedEvents, ownershipStarted, ownershipChanged,
        ] = await Promise.all([
          activeContract.queryFilter(activeContract.filters.Transfer(), 0, "latest"),
          activeContract.queryFilter(activeContract.filters.AccountFrozen(), 0, "latest"),
          activeContract.queryFilter(activeContract.filters.AccountUnfrozen(), 0, "latest"),
          activeContract.queryFilter(activeContract.filters.TokensMinted(), 0, "latest"),
          activeContract.queryFilter(activeContract.filters.Paused(), 0, "latest"),
          activeContract.queryFilter(activeContract.filters.Unpaused(), 0, "latest"),
          activeContract.filters.RoleGranted
            ? activeContract.queryFilter(activeContract.filters.RoleGranted(), 0, "latest")
            : Promise.resolve([]),
          activeContract.queryFilter(activeContract.filters.RoleRevoked()),
          activeContract.queryFilter(activeContract.filters.OwnershipTransferStarted()),
          activeContract.queryFilter(activeContract.filters.OwnershipTransferred()),
        ]);

        // Reconstruct currently frozen accounts from AccountFrozen events (Section 2.3)
        const candidateFrozen = new Map();
        frozenEvents.forEach((ev) => {
          if (ev.args?.account) candidateFrozen.set(ev.args.account, ev.transactionHash);
        });

        const frozenChecks = await Promise.all(
          Array.from(candidateFrozen.keys()).map(async (addr) => {
            const frozenNow = await activeContract.isFrozen(addr);
            if (!frozenNow) return null;
            const [reason, reasonCode, fAt, bal] = await Promise.all([
              activeContract.freezeReason(addr).catch(() => ""),
              activeContract.freezeReasonCode(addr).catch(() => 0n),
              activeContract.frozenAt(addr).catch(() => 0n),
              activeContract.balanceOf(addr),
            ]);
            return {
              address: addr,
              reason,
              reasonCode: Number(reasonCode),
              frozenAt: Number(fAt),
              balance: bal,
            };
          })
        );
        const activeFrozenDetails = frozenChecks.filter(Boolean);
        setFrozenAccounts(activeFrozenDetails);
        const notes = activeFrozenDetails.length ? await api("freeze-notes") : {};
        setOffchainFreezeNotes(Object.fromEntries(activeFrozenDetails.map(({ address }) =>
          [address.toLowerCase(), notes[candidateFrozen.get(address)] || ""])));

        // Reconstruct current Role Members for Multi-Admin panel
        if (minterRoleHash && freezerRoleHash && pauserRoleHash) {
          const candidatesByRole = {
            MINTER_ROLE: new Set([owner]),
            FREEZER_ROLE: new Set([owner]),
            PAUSER_ROLE: new Set([owner]),
          };
          roleGrantedEvents.forEach((ev) => {
            const r = ev.args?.role;
            const acc = ev.args?.account;
            if (!acc) return;
            if (r === minterRoleHash) candidatesByRole.MINTER_ROLE.add(acc);
            if (r === freezerRoleHash) candidatesByRole.FREEZER_ROLE.add(acc);
            if (r === pauserRoleHash) candidatesByRole.PAUSER_ROLE.add(acc);
          });

          const resolveRoleList = async (roleHash, addrSet) => {
            const arr = Array.from(addrSet).filter(Boolean);
            const flags = await Promise.all(
              arr.map((a) => activeContract.hasRole(roleHash, a).catch(() => false))
            );
            return arr.filter((_, i) => flags[i]);
          };

          const [minters, freezers, pausers] = await Promise.all([
            resolveRoleList(minterRoleHash, candidatesByRole.MINTER_ROLE),
            resolveRoleList(freezerRoleHash, candidatesByRole.FREEZER_ROLE),
            resolveRoleList(pauserRoleHash, candidatesByRole.PAUSER_ROLE),
          ]);
          setRoleMembers({
            MINTER_ROLE: minters,
            FREEZER_ROLE: freezers,
            PAUSER_ROLE: pausers,
          });
        }

        // Resolve block timestamps in batch
        const blockNumbers = new Set();
        [...transferEvents, ...pausedEvents, ...unpausedEvents, ...roleGrantedEvents, ...roleRevokedEvents,
          ...ownershipStarted, ...ownershipChanged].forEach((ev) =>
          blockNumbers.add(ev.blockNumber)
        );

        const blockTimestamps = {};
        const transferBlocks = new Set(transferEvents.filter(ev =>
          ev.args.from !== ethers.ZeroAddress && ev.args.to !== ethers.ZeroAddress).map(ev => ev.blockNumber));
        const actors = new Map();
        await Promise.all(
          Array.from(blockNumbers).map(async (bn) => {
            const blk = await activeProvider.getBlock(bn, transferBlocks.has(bn));
            blockTimestamps[bn] = blk ? blk.timestamp : 0;
            if (blk && transferBlocks.has(bn)) indexTransferActors(blk.prefetchedTransactions, targetAddress, actors);
          })
        );

        // Format Transfer events & compute holders
        const seenAddresses = new Set();
        const formattedTransfers = transferEvents
          .map((ev) => {
            const from = ev.args.from;
            const to = ev.args.to;
            const value = ev.args.value;
            if (from !== ethers.ZeroAddress) seenAddresses.add(from);
            if (to !== ethers.ZeroAddress) seenAddresses.add(to);

            let txType = "Transfer";
            if (from === ethers.ZeroAddress) txType = "Mint";
            else if (to === ethers.ZeroAddress) txType = "Burn";

            return {
              id: `${ev.transactionHash}-${ev.index}`,
              txHash: ev.transactionHash,
              blockNumber: ev.blockNumber,
              timestamp: blockTimestamps[ev.blockNumber] || 0,
              from,
              to,
              value,
              type: txType,
              actor: txType === "Transfer" ? actors.get(ev.transactionHash) : undefined,
            };
          })
          .reverse();

        setTransfers(formattedTransfers);

        // Build holders analytics
        const frozenSet = new Set(
          activeFrozenDetails.map((f) => f.address.toLowerCase())
        );
        if (seenAddresses.size > 0) {
          const addrArray = Array.from(seenAddresses);
          const balances = await Promise.all(
            addrArray.map((addr) => activeContract.balanceOf(addr))
          );
          const holderItems = addrArray
            .map((addr, idx) => ({
              address: addr,
              balance: balances[idx],
              isFrozen: frozenSet.has(addr.toLowerCase()),
              sharePercent:
                totalSupply > 0n
                  ? Number((balances[idx] * 10000n) / totalSupply) / 100
                  : 0,
            }))
            .filter((h) => h.balance > 0n)
            .sort((a, b) => (b.balance > a.balance ? 1 : b.balance < a.balance ? -1 : 0));

          setHolders(holderItems);
          setActiveWalletsCount(holderItems.length);
        } else {
          setHolders([]);
          setActiveWalletsCount(0);
        }

        // Format Freeze / Unfreeze history
        const freezeItems = frozenEvents.map((ev) => ({
          id: `${ev.transactionHash}-${ev.index}`,
          txHash: ev.transactionHash,
          blockNumber: ev.blockNumber,
          action: "FREEZE",
          account: ev.args.account,
          admin: ev.args.admin,
          reasonCode: Number(ev.args.reasonCode || 0),
          reason: ev.args.reason,
          timestamp: Number(ev.args.timestamp),
        }));

        const unfreezeItems = unfrozenEvents.map((ev) => ({
          id: `${ev.transactionHash}-${ev.index}`,
          txHash: ev.transactionHash,
          blockNumber: ev.blockNumber,
          action: "UNFREEZE",
          account: ev.args.account,
          admin: ev.args.admin,
          reasonCode: 0,
          reason: "Mở khóa quyền giao dịch",
          timestamp: Number(ev.args.timestamp),
        }));

        const mergedFreezeHistory = [...freezeItems, ...unfreezeItems].sort(
          (a, b) => b.blockNumber - a.blockNumber || b.timestamp - a.timestamp
        );
        setFreezeHistory(mergedFreezeHistory);

        // Unified Admin Activity Log
        const mintItems = mintedEvents.map((ev) => ({
          id: `${ev.transactionHash}-${ev.index}`,
          txHash: ev.transactionHash,
          blockNumber: ev.blockNumber,
          action: "MINT",
          target: ev.args.to,
          admin: ev.args.admin,
          detail: `Phát hành thêm ${ethers.formatUnits(
            ev.args.amount,
            Number(decimals)
          )} ${symbol}`,
          timestamp: Number(ev.args.timestamp),
        }));

        const pauseItems = pausedEvents.map((ev) => ({
          id: `${ev.transactionHash}-${ev.index}`,
          txHash: ev.transactionHash,
          blockNumber: ev.blockNumber,
          action: "PAUSE",
          target: "Toàn bộ hệ thống",
          admin: ev.args.account,
          detail: "Kích hoạt Emergency Pause (tạm dừng giao dịch)",
          timestamp: blockTimestamps[ev.blockNumber] || 0,
        }));

        const unpauseItems = unpausedEvents.map((ev) => ({
          id: `${ev.transactionHash}-${ev.index}`,
          txHash: ev.transactionHash,
          blockNumber: ev.blockNumber,
          action: "UNPAUSE",
          target: "Toàn bộ hệ thống",
          admin: ev.args.account,
          detail: "Tắt Emergency Pause (khôi phục giao dịch)",
          timestamp: blockTimestamps[ev.blockNumber] || 0,
        }));

        const names = new Map([[ethers.ZeroHash, "DEFAULT_ADMIN_ROLE"], [minterRoleHash, "MINTER_ROLE"],
          [freezerRoleHash, "FREEZER_ROLE"], [pauserRoleHash, "PAUSER_ROLE"]]);
        const permissions = [...roleGrantedEvents, ...roleRevokedEvents].map(ev => ({
          id: `${ev.transactionHash}-${ev.index}`, txHash: ev.transactionHash, blockNumber: ev.blockNumber,
          action: ev.fragment.name === "RoleGranted" ? "GRANT_ROLE" : "REVOKE_ROLE", admin: ev.args.sender,
          target: ev.args.account, detail: names.get(ev.args.role) || ev.args.role, timestamp: blockTimestamps[ev.blockNumber],
        }));
        const ownership = await Promise.all([...ownershipStarted, ...ownershipChanged].map(async ev => ({
          id: `${ev.transactionHash}-${ev.index}`, txHash: ev.transactionHash, blockNumber: ev.blockNumber,
          action: ev.fragment.name === "OwnershipTransferStarted" ? "PROPOSE_OWNER" : "CHANGE_OWNER",
          admin: (await activeProvider.getTransaction(ev.transactionHash))?.from,
          target: ev.args.newOwner, detail: `Owner: ${ev.args.previousOwner} → ${ev.args.newOwner}`,
          timestamp: blockTimestamps[ev.blockNumber],
        })));
        const allAdminLogs = [
          ...permissions, ...ownership,
          ...freezeItems.map((i) => ({
            ...i,
            target: i.account,
            detail: i.reasonCode ? `[Code ${i.reasonCode}] ${i.reason}` : i.reason,
          })),
          ...unfreezeItems.map((i) => ({
            ...i,
            target: i.account,
            detail: i.reason,
          })),
          ...mintItems,
          ...pauseItems,
          ...unpauseItems,
        ].sort((a, b) => b.blockNumber - a.blockNumber || b.timestamp - a.timestamp);

        setAdminLogs(allAdminLogs);
        setContractDeployed(true);
        setRefreshError("");
      } catch (err) {
        setContractDeployed(false);
        setRefreshError("Không đọc được dữ liệu hiện tại. Hãy kiểm tra node rồi bấm thử lại.");
        console.error("refreshData error:", err);
      } finally {
        setIsRefreshing(false);
      }
    },
    [provider, account, contract, contractAddress]
  );

  // =========================================================================
  // Only an OTP-verified server session can select the wallet. The browser
  // has a read-only provider and cannot request another account's signer.
  const finishLogin = async ({ token, accounts, expiresIn, ...user }, restored = false) => {
    const rpc = new ethers.JsonRpcProvider(window.location.origin + "/api/read");
    const instance = new ethers.Contract(contractAddress, contractArtifact.abi, rpc);
    if (token) setSession(token);
    setCustomContacts(loadJsonStorage(contactKey(user.address), {}));
    setCurrentUser({ ...user, expiresIn });
    setLocalAccounts(accounts);
    setChainId(contractArtifact.chainId);
    setProvider(rpc);
    setContract(instance);
    setAccount(user.address);
    if (!restored) showToast("success", "Đăng nhập thành công", "Xin chào " + user.displayName);
    await refreshData(instance, rpc, user.address, contractAddress);
  };

  useEffect(() => {
    if (!hasSession()) return;
    let active = true;
    api("resume").then(profile => active && finishLogin(profile, true)).catch(err => {
      if (active) {
        setSession(null);
        showToast("error", "Chưa thể khôi phục phiên", err.message);
      }
    }).finally(() => { if (active) setRestoring(false); });
    return () => { active = false; };
  }, []);

  useEffect(() => () => provider?.destroy(), [provider]);

  const disconnectWallet = useCallback(() => {
    api("logout").catch(() => {});
    setSession(null);
    reset();
  }, [reset]);

  useEffect(() => {
    if (!currentUser) return;
    const expire = () => {
      disconnectWallet();
      showToast("error", "Phiên đã hết hạn", "Vui lòng đăng nhập lại.");
    };
    const timeout = setTimeout(expire, currentUser.expiresIn * 1000);
    window.addEventListener("session-expired", expire);
    return () => {
      clearTimeout(timeout);
      window.removeEventListener("session-expired", expire);
    };
  }, [currentUser, disconnectWallet, showToast]);

  const write = (method, ...args) => api("write", { method, args: args.map(String) });

  // Generic transaction runner with toast feedback
  const executeTx = useCallback(
    async (actionTitle, request, successMsg) => {
      if (!contract) {
        showToast(
          "error",
          "Chưa kết nối Contract",
          "Vui lòng đăng nhập và đảm bảo Smart Contract đã được deploy."
        );
        return false;
      }
      showToast(
        "loading",
        actionTitle,
        "Đang gửi giao dịch tới Local Blockchain..."
      );
      try {
        const tx = await request();
        await refreshData();
        const txNote = `Tx: ${tx.hash.slice(0, 18)}...`;
        showToast(
          "success",
          `${actionTitle} thành công`,
          tx.warning || (successMsg ? `${successMsg} (${txNote})` : txNote)
        );
        return true;
      } catch (err) {
        console.error(actionTitle, err);
        showToast("error", `${actionTitle} thất bại`, parseWeb3Error(err), 7000);
        return false;
      }
    },
    [contract, refreshData, showToast]
  );

  // Contract write methods
  const freezeAccount = async (target, reasonCode = 1, offchainNote = "") => {
    const ok = await executeTx(
      "Đóng băng tài khoản",
      () => api("write", { method: "freezeAccount", args: [target, String(reasonCode)], note: offchainNote }),
      `Đã đóng băng ví ${getAddressLabel(target) || target.slice(0, 10)} (Code #${reasonCode}).`
    );
    return ok;
  };

  const unfreezeAccount = async (target) => {
    const ok = await executeTx(
      "Mở đóng băng tài khoản",
      () => write("unfreezeAccount", target),
      `Đã mở khóa quyền giao dịch cho ví ${getAddressLabel(target) || target.slice(0, 10)}.`
    );
    return ok;
  };

  const mintTokens = (to, amountStr) => {
    const amountWei = ethers.parseUnits(amountStr, tokenInfo.decimals);
    return executeTx(
      "Phát hành thêm Token",
      () => write("mint", to, amountWei),
      `Đã phát hành ${amountStr} ${tokenInfo.symbol} đến ${getAddressLabel(to) || to.slice(0, 10)}.`
    );
  };

  const burnTokens = (amountStr) => {
    const amountWei = ethers.parseUnits(amountStr, tokenInfo.decimals);
    return executeTx(
      "Đốt Token (Burn)",
      () => write("burn", amountWei),
      `Đã đốt ${amountStr} ${tokenInfo.symbol}.`
    );
  };

  const togglePause = () => {
    return executeTx(
      tokenInfo.paused ? "Tắt Emergency Pause" : "Kích hoạt Emergency Pause",
      () => write(tokenInfo.paused ? "unpause" : "pause"),
      tokenInfo.paused
        ? "Hệ thống đã hoạt động giao dịch trở lại."
        : "Đã tạm dừng toàn bộ giao dịch token trên hệ thống!"
    );
  };

  const grantAdminRole = (roleName, target) => {
    const hash = roleHashes[roleName];
    if (!hash) return Promise.resolve(false);
    return executeTx(
      `Cấp quyền ${roleName}`,
      () => write("grantRole", hash, target),
      `Đã cấp ${roleName} cho ${getAddressLabel(target) || target.slice(0, 10)}.`
    );
  };

  const revokeAdminRole = (roleName, target) => {
    const hash = roleHashes[roleName];
    if (!hash) return Promise.resolve(false);
    return executeTx(
      `Thu hồi quyền ${roleName}`,
      () => write("revokeRole", hash, target),
      `Đã thu hồi ${roleName} của ${getAddressLabel(target) || target.slice(0, 10)}.`
    );
  };

  const revokeAllAdminRoles = async (target, rolesToRevoke) => {
    if (!contract || !rolesToRevoke || rolesToRevoke.length === 0) return false;
    showToast(
      "loading",
      "Hủy quyền Admin phụ",
      `Đang thu hồi ${rolesToRevoke.length} quyền của ${getAddressLabel(target) || target.slice(0, 10)}...`
    );
    try {
      for (const roleName of rolesToRevoke) {
        const hash = roleHashes[roleName];
        if (!hash) continue;
        await write("revokeRole", hash, target);
      }
      await refreshData();
      showToast(
        "success",
        "Đã hủy toàn bộ quyền Admin phụ",
        `${getAddressLabel(target) || target.slice(0, 10)} đã trở về tài khoản User thường.`
      );
      return true;
    } catch (err) {
      showToast("error", "Hủy quyền Admin phụ thất bại", parseWeb3Error(err), 7000);
      return false;
    }
  };

  const transferOwnership2Step = (newOwner) => {
    return executeTx(
      "Đề xuất chuyển quyền Owner (Bước 1/2)",
      () => write("transferOwnership", newOwner),
      `Đã đề xuất ${getAddressLabel(newOwner) || newOwner.slice(0, 10)} làm Owner mới. Ví đó cần bấm Chấp nhận để hoàn tất.`
    );
  };

  const acceptOwnership2Step = () => {
    return executeTx(
      "Chấp nhận quyền Owner (Bước 2/2)",
      () => write("acceptOwnership"),
      "Bạn đã chính thức trở thành Owner mới của SecureToken!"
    );
  };

  const approveTokens = (spender, amountStr) => {
    const amountWei = ethers.parseUnits(amountStr, tokenInfo.decimals);
    return executeTx(
      "Cấp quyền (Approve)",
      () => write("approve", spender, amountWei),
      `Đã cấp hạn mức ${amountStr} ${tokenInfo.symbol} cho ${getAddressLabel(spender) || spender.slice(0, 10)}.`
    );
  };

  const checkAccountStatus = async (addr) => {
    if (!contract || !ethers.isAddress(addr)) return null;
    const [frozen, reasonCode, reason, fAt, balance] = await Promise.all([
      contract.isFrozen(addr),
      contract.freezeReasonCode(addr).catch(() => 0n),
      contract.freezeReason(addr).catch(() => ""),
      contract.frozenAt(addr).catch(() => 0n),
      contract.balanceOf(addr),
    ]);
    return {
      address: addr,
      isFrozen: frozen,
      reasonCode: Number(reasonCode),
      reason,
      frozenAt: Number(fAt),
      balance,
      offchainNote: offchainFreezeNotes[addr.toLowerCase()] || "",
    };
  };

  const checkAllowance = async (ownerAddr, spenderAddr) => {
    if (!contract || !ethers.isAddress(ownerAddr) || !ethers.isAddress(spenderAddr)) {
      return 0n;
    }
    return contract.allowance(ownerAddr, spenderAddr);
  };

  return (
    <Web3Context.Provider
      value={{
        restoring,
        refreshError,
        localAccounts,
        currentUser,
        account,
        chainId,
        isAdmin,
        userRoles,
        roleMembers,
        contractAddress,
        contractDeployed,
        isRefreshing,
        tokenInfo,
        userState,
        frozenAccounts,
        offchainFreezeNotes,
        holders,
        activeWalletsCount,
        transfers,
        freezeHistory,
        adminLogs,
        addressBook,
        getAddressLabel,
        saveContactName,
        explorerTx,
        openTxExplorer,
        closeTxExplorer,
        toast,
        clearToast,
        showToast,
        finishLogin,
        disconnectWallet,
        refreshData,
        freezeAccount,
        unfreezeAccount,
        mintTokens,
        burnTokens,
        togglePause,
        grantAdminRole,
        revokeAdminRole,
        revokeAllAdminRoles,
        transferOwnership2Step,
        acceptOwnership2Step,
        approveTokens,
        checkAccountStatus,
        checkAllowance,
      }}
    >
      {children}
    </Web3Context.Provider>
  );
}

export function useWeb3() {
  const ctx = useContext(Web3Context);
  if (!ctx) throw new Error("useWeb3 must be used within Web3Provider");
  return ctx;
}
