import React, { useState, useRef, useEffect, useMemo } from "react";
import { ethers } from "ethers";
import { User, Search, UserPlus, Check, X } from "lucide-react";
import { useWeb3 } from "../context/Web3Context";
import { shortenAddress } from "../utils/format";

/**
 * Searchable Wallet Address Input with User Name Directory.
 * Users can type either a User's Name (e.g. "User A", "Admin", custom name)
 * OR a raw Ethereum address (0x...) to find and select recipients effortlessly.
 */
export function AddressBookInput({
  value,
  onChange,
  placeholder = "Tìm theo tên User hoặc nhập địa chỉ 0x...",
  excludeAddress = "",
  compact = false,
}) {
  const { addressBook, getAddressLabel, saveContactName } = useWeb3();

  const [query, setQuery] = useState("");
  const [isOpen, setIsOpen] = useState(false);
  const [isNaming, setIsNaming] = useState(false);
  const [newName, setNewName] = useState("");
  const wrapperRef = useRef(null);

  const trimmedVal = (value || "").trim();
  const isValidAddr = ethers.isAddress(trimmedVal);
  const resolvedLabel = isValidAddr ? getAddressLabel(trimmedVal) : "";

  // Close dropdown on outside click
  useEffect(() => {
    const handleClickOutside = (e) => {
      if (wrapperRef.current && !wrapperRef.current.contains(e.target)) {
        setIsOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const filteredContacts = useMemo(() => {
    const q = (query || "").trim().toLowerCase();
    const excludeLower = (excludeAddress || "").toLowerCase();
    return addressBook.filter((item) => {
      if (excludeLower && item.address.toLowerCase() === excludeLower) {
        return false;
      }
      if (!q) return true;
      return (
        item.name.toLowerCase().includes(q) ||
        item.address.toLowerCase().includes(q) ||
        (item.tag || "").toLowerCase().includes(q)
      );
    });
  }, [addressBook, query, excludeAddress]);

  const handleInputChange = (e) => {
    const text = e.target.value;
    onChange(text);
    setQuery(text);
    setIsOpen(true);
  };

  const handleSelectContact = (contact) => {
    onChange(contact.address);
    setQuery("");
    setIsOpen(false);
  };

  const handleSaveName = (e) => {
    e.preventDefault();
    if (!isValidAddr) return;
    if (saveContactName(trimmedVal, newName)) {
      setIsNaming(false);
      setNewName("");
    }
  };

  return (
    <div ref={wrapperRef} className="relative space-y-1.5">
      <div className="relative">
        <Search className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
        <input
          type="text"
          value={value}
          onChange={handleInputChange}
          onFocus={() => setIsOpen(true)}
          placeholder={placeholder}
          className={`w-full pl-9 pr-9 rounded-xl bg-slate-950 border border-slate-700/80 font-mono text-white placeholder-slate-500 focus:outline-none focus:border-sky-500 ${
            compact ? "py-2 text-xs" : "py-2.5 text-sm"
          }`}
        />
        {value && (
          <button
            type="button"
            onClick={() => {
              onChange("");
              setQuery("");
            }}
            className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-200 p-0.5"
            title="Xóa"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        )}
      </div>

      {/* Resolved User Name Badge + Save/Rename Contact Action */}
      {isValidAddr && (
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-1.5">
            <User className="w-3.5 h-3.5 text-sky-400" />
            {resolvedLabel ? (
              <span className="text-sky-300 font-semibold">
                {resolvedLabel}
              </span>
            ) : (
              <span className="text-slate-400">Chưa có tên trong danh bạ</span>
            )}
          </div>

          {!isNaming ? (
            <button
              type="button"
              onClick={() => {
                setNewName(resolvedLabel || "");
                setIsNaming(true);
              }}
              className="inline-flex items-center gap-1 text-[11px] text-slate-400 hover:text-sky-300 transition-colors"
            >
              <UserPlus className="w-3 h-3" />
              {resolvedLabel ? "Đổi tên user" : "Lưu tên user"}
            </button>
          ) : (
            <div className="flex items-center gap-1.5">
              <input
                type="text"
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="VD: Nguyễn Văn A"
                className="px-2 py-1 rounded-lg bg-slate-900 border border-slate-700 text-xs text-white focus:outline-none focus:border-sky-500 w-36"
              />
              <button
                type="button"
                onClick={handleSaveName}
                className="p-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white"
                title="Lưu tên"
              >
                <Check className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setIsNaming(false)}
                className="p-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300"
                title="Hủy"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
        </div>
      )}

      {/* Searchable Dropdown */}
      {isOpen && filteredContacts.length > 0 && (
        <div className="absolute z-30 left-0 right-0 mt-1 max-h-56 overflow-y-auto rounded-xl bg-slate-900 border border-slate-700 shadow-2xl divide-y divide-slate-800/80">
          <div className="px-3 py-1.5 text-[10px] font-semibold uppercase tracking-wider text-slate-400 bg-slate-950/70">
            Danh bạ User ({filteredContacts.length}) — bấm để chọn nhanh
          </div>
          {filteredContacts.map((contact) => (
            <button
              key={contact.address}
              type="button"
              onClick={() => handleSelectContact(contact)}
              className="w-full px-3 py-2.5 text-left hover:bg-sky-500/10 flex items-center justify-between gap-2 transition-colors"
            >
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span className="text-xs font-semibold text-white truncate">
                    {contact.name}
                  </span>
                  <span className="px-1.5 py-0.5 rounded text-[10px] font-medium bg-slate-800 text-slate-300 border border-slate-700">
                    {contact.tag}
                  </span>
                </div>
                <p className="text-[11px] font-mono text-slate-400 truncate mt-0.5">
                  {contact.address}
                </p>
              </div>
              <span className="text-[11px] font-mono text-sky-400 shrink-0">
                {shortenAddress(contact.address, 6, 4)}
              </span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
