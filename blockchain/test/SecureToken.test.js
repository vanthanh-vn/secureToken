const { expect } = require("chai");
require("@nomicfoundation/hardhat-chai-matchers");
const { ethers } = require("hardhat");

describe("SecureToken v2 (ERC-20 Freezable + Pausable + Ownable2Step + RBAC + MaxSupply)", function () {
  const INITIAL_SUPPLY = 1_000_000n;
  const MAX_SUPPLY = 10_000_000n;
  const ONE_TOKEN = ethers.parseUnits("1", 18);

  const REASON_SUSPICIOUS = 1;
  const REASON_COMPROMISED = 2;
  const REASON_INVESTIGATION = 3;
  const REASON_OTHER = 4;

  let token;
  let owner;
  let userA;
  let userB;
  let userC;
  const authority = ethers.Wallet.createRandom();

  async function authorize(operator, from, to, amount, lifetime = 120) {
    const deadline = (await ethers.provider.getBlock("latest")).timestamp + lifetime;
    const digest = await token.otpDigest(operator.address, from, to, amount, deadline);
    return [deadline, await authority.signMessage(ethers.getBytes(digest))];
  }

  async function send(operator, to, amount, from = operator.address) {
    const proof = await authorize(operator, from, to, amount);
    return token.connect(operator).transferWithOtp(from, to, amount, ...proof);
  }

  beforeEach(async function () {
    [owner, userA, userB, userC] = await ethers.getSigners();
    const SecureToken = await ethers.getContractFactory("SecureToken");
    token = await SecureToken.deploy(INITIAL_SUPPLY, authority.address);
    await token.waitForDeployment();
  });

  it("rejects unsigned transfers, substitutions, expired approvals and replay", async () => {
    const from = owner.address, to = userA.address;
    await expect(token.transfer(to, 1)).to.be.revertedWith("OTP required");
    await token.approve(userB.address, 1);
    await expect(token.connect(userB).transferFrom(from, to, 1)).to.be.revertedWith("OTP required");
    const expired = await authorize(owner, from, to, 1, -1);
    await expect(token.transferWithOtp(from, to, 1, ...expired)).to.be.revertedWith("OTP authorization expired");
    const proof = await authorize(owner, from, to, 1);
    for (const [caller, source, receiver, amount] of [
      [owner, from, userC.address, 1], [owner, from, to, 2],
      [userB, from, to, 1], [owner, userB.address, to, 1],
    ]) {
      await expect(token.connect(caller).transferWithOtp(source, receiver, amount, ...proof))
        .to.be.revertedWith("Invalid OTP authorization");
    }
    await token.transferWithOtp(from, to, 1, ...proof);
    await expect(token.transferWithOtp(from, to, 1, ...proof)).to.be.revertedWith("Invalid OTP authorization");
  });

  describe("1. Core Test Cases (Mục 8.1 — 16 kịch bản nghiệm thu)", function () {
    it("TC01: Deploy SecureToken thành công và gán đúng Owner", async function () {
      expect(await token.getAddress()).to.be.properAddress;
      expect(await token.owner()).to.equal(owner.address);
    });

    it("TC02: Kiểm tra Token Name là 'Secure Token'", async function () {
      expect(await token.name()).to.equal("Secure Token");
    });

    it("TC03: Kiểm tra Symbol là 'SEC' và Decimals là 18", async function () {
      expect(await token.symbol()).to.equal("SEC");
      expect(await token.decimals()).to.equal(18n);
    });

    it("TC04: Kiểm tra Initial Supply là 1,000,000 SEC và MAX_SUPPLY là 10,000,000 SEC", async function () {
      expect(await token.totalSupply()).to.equal(INITIAL_SUPPLY * ONE_TOKEN);
      expect(await token.balanceOf(owner.address)).to.equal(INITIAL_SUPPLY * ONE_TOKEN);
      expect(await token.MAX_SUPPLY()).to.equal(MAX_SUPPLY * ONE_TOKEN);
    });

    it("TC05: Admin Mint Token thành công và phát Event TokensMinted + AdminAction", async function () {
      const mintAmount = ethers.parseUnits("5000", 18);
      await expect(token.mint(userA.address, mintAmount))
        .to.emit(token, "TokensMinted")
        .and.to.emit(token, "AdminAction");

      expect(await token.balanceOf(userA.address)).to.equal(mintAmount);
      expect(await token.totalSupply()).to.equal(INITIAL_SUPPLY * ONE_TOKEN + mintAmount);
    });

    it("TC06: User gọi Mint Token phải bị Revert", async function () {
      await expect(
        token.connect(userA).mint(userA.address, ethers.parseUnits("1000", 18))
      ).to.be.revertedWith("Access denied: missing required admin role");
    });

    it("TC07: Admin Freeze Wallet với Reason Code (1-4) thành công", async function () {
      await token.freezeAccount(userA.address, REASON_SUSPICIOUS);

      expect(await token.isFrozen(userA.address)).to.equal(true);
      expect(await token.freezeReasonCode(userA.address)).to.equal(1n);
      expect(await token.freezeReason(userA.address)).to.equal("Suspicious Activity");
      expect(await token.getFreezeReason(userA.address)).to.equal("Suspicious Activity");
      expect(await token.frozenAt(userA.address)).to.be.gt(0n);
    });

    it("TC08: User gọi Freeze Wallet phải bị Revert", async function () {
      await expect(
        token.connect(userA).freezeAccount(userB.address, REASON_SUSPICIOUS)
      ).to.be.revertedWith("Access denied: missing required admin role");
    });

    it("TC09: Admin Freeze ví đã Frozen phải bị Revert", async function () {
      await token.freezeAccount(userA.address, REASON_SUSPICIOUS);
      await expect(
        token.freezeAccount(userA.address, REASON_COMPROMISED)
      ).to.be.revertedWith("Account is already frozen");
    });

    it("TC10: Admin Unfreeze Wallet thành công (và User gọi Unfreeze bị Revert)", async function () {
      await token.freezeAccount(userA.address, REASON_INVESTIGATION);

      await expect(
        token.connect(userA).unfreezeAccount(userA.address)
      ).to.be.revertedWith("Access denied: missing required admin role");

      await token.unfreezeAccount(userA.address);
      expect(await token.isFrozen(userA.address)).to.equal(false);
      expect(await token.freezeReasonCode(userA.address)).to.equal(0n);
      expect(await token.freezeReason(userA.address)).to.equal("");
      expect(await token.frozenAt(userA.address)).to.equal(0n);
    });

    it("TC11: Ví Frozen gửi Token (transfer) phải bị Revert và giữ nguyên số dư", async function () {
      const initial = ethers.parseUnits("1000", 18);
      await send(owner, userA.address, initial);
      await token.freezeAccount(userA.address, REASON_COMPROMISED);

      await expect(
        send(userA, userB.address, ethers.parseUnits("50", 18))
      ).to.be.revertedWith("Sender account is frozen");

      expect(await token.balanceOf(userA.address)).to.equal(initial);
    });

    it("TC12: Chuyển Token đến ví Frozen phải bị Revert", async function () {
      await send(owner, userB.address, ethers.parseUnits("500", 18));
      await token.freezeAccount(userA.address, REASON_INVESTIGATION);

      await expect(
        send(userB, userA.address, ethers.parseUnits("100", 18))
      ).to.be.revertedWith("Recipient account is frozen");
    });

    it("TC13: TransferFrom với chủ sở hữu Frozen (dù đã approve trước) phải bị Revert", async function () {
      await send(owner, userA.address, ethers.parseUnits("1000", 18));
      await token.connect(userA).approve(userB.address, ethers.parseUnits("300", 18));
      await token.freezeAccount(userA.address, REASON_SUSPICIOUS);

      await expect(
        send(userB, userC.address, ethers.parseUnits("100", 18), userA.address)
      ).to.be.revertedWith("Sender account is frozen");
    });

    it("TC14: Transfer thành công sau khi Admin Unfreeze", async function () {
      await send(owner, userA.address, ethers.parseUnits("1000", 18));
      await token.freezeAccount(userA.address, REASON_OTHER);
      await token.unfreezeAccount(userA.address);

      await send(userA, userB.address, ethers.parseUnits("200", 18));
      expect(await token.balanceOf(userA.address)).to.equal(ethers.parseUnits("800", 18));
      expect(await token.balanceOf(userB.address)).to.equal(ethers.parseUnits("200", 18));
    });

    it("TC15: Kiểm tra Event AccountFrozen (có reasonCode) và AdminAction khi Freeze", async function () {
      await expect(token.freezeAccount(userA.address, REASON_SUSPICIOUS))
        .to.emit(token, "AccountFrozen")
        .and.to.emit(token, "AdminAction");
    });

    it("TC16: Kiểm tra Event AccountUnfrozen và AdminAction khi Unfreeze", async function () {
      await token.freezeAccount(userA.address, REASON_SUSPICIOUS);
      await expect(token.unfreezeAccount(userA.address))
        .to.emit(token, "AccountUnfrozen")
        .and.to.emit(token, "AdminAction");
    });
  });

  describe("2. Upgraded Security: Ownable2Step, Multi-Admin RBAC, MAX_SUPPLY & Reason Codes", function () {
    beforeEach(async function () {
      await send(owner, userA.address, ethers.parseUnits("1000", 18));
      await send(owner, userB.address, ethers.parseUnits("1000", 18));
    });

    it("Should enforce MAX_SUPPLY cap when minting", async function () {
      const remaining = (MAX_SUPPLY - INITIAL_SUPPLY) * ONE_TOKEN;
      await expect(
        token.mint(userA.address, remaining + 1n)
      ).to.be.revertedWith("Exceeds max supply");

      await token.mint(userA.address, remaining);
      expect(await token.totalSupply()).to.equal(MAX_SUPPLY * ONE_TOKEN);
    });

    it("Should reject invalid freeze reason codes outside 1..4", async function () {
      await expect(token.freezeAccount(userA.address, 0)).to.be.revertedWith(
        "Invalid freeze reason code (1-4)"
      );
      await expect(token.freezeAccount(userA.address, 5)).to.be.revertedWith(
        "Invalid freeze reason code (1-4)"
      );
    });

    it("Should support Ownable2Step safe ownership transfer", async function () {
      await token.transferOwnership(userA.address);
      expect(await token.owner()).to.equal(owner.address);
      expect(await token.pendingOwner()).to.equal(userA.address);
      expect(await token.hasRole(await token.DEFAULT_ADMIN_ROLE(), owner.address)).to.equal(true);

      await expect(
        token.connect(userB).acceptOwnership()
      ).to.be.revertedWithCustomError(token, "OwnableUnauthorizedAccount");

      await token.connect(userA).acceptOwnership();
      expect(await token.owner()).to.equal(userA.address);
      expect(await token.pendingOwner()).to.equal(ethers.ZeroAddress);
      for (const role of [await token.DEFAULT_ADMIN_ROLE(), await token.MINTER_ROLE(),
        await token.FREEZER_ROLE(), await token.PAUSER_ROLE()]) {
        expect(await token.hasRole(role, userA.address)).to.equal(true);
        expect(await token.hasRole(role, owner.address)).to.equal(false);
      }
    });

    it("Should support Multi-Admin RBAC (FREEZER_ROLE, MINTER_ROLE, PAUSER_ROLE)", async function () {
      const FREEZER_ROLE = await token.FREEZER_ROLE();
      const MINTER_ROLE = await token.MINTER_ROLE();
      const PAUSER_ROLE = await token.PAUSER_ROLE();

      // Grant FREEZER_ROLE to userA
      await token.grantRole(FREEZER_ROLE, userA.address);
      await token.connect(userA).freezeAccount(userB.address, REASON_INVESTIGATION);
      expect(await token.isFrozen(userB.address)).to.equal(true);

      // userA still cannot mint or pause
      await expect(
        token.connect(userA).mint(userC.address, ONE_TOKEN)
      ).to.be.revertedWith("Access denied: missing required admin role");

      // Grant MINTER_ROLE & PAUSER_ROLE to userC
      await token.grantRole(MINTER_ROLE, userC.address);
      await token.grantRole(PAUSER_ROLE, userC.address);

      await token.connect(userC).mint(userC.address, ethers.parseUnits("100", 18));
      expect(await token.balanceOf(userC.address)).to.equal(ethers.parseUnits("100", 18));

      await token.connect(userC).pause();
      expect(await token.paused()).to.equal(true);
      await token.connect(userC).unpause();
      expect(await token.paused()).to.equal(false);
    });

    it("Should strictly enforce Allowance rules for frozen owner & frozen spender", async function () {
      await token.connect(userB).approve(userA.address, ethers.parseUnits("200", 18));
      await token.freezeAccount(userA.address, REASON_SUSPICIOUS);

      // Frozen spender cannot approve or transferFrom
      await expect(
        token.connect(userA).approve(userC.address, ethers.parseUnits("50", 18))
      ).to.be.revertedWith("Account is frozen");

      await expect(
        send(userA, userC.address, ethers.parseUnits("50", 18), userB.address)
      ).to.be.revertedWith("Spender account is frozen");

      // Old allowance is preserved and works again once unfrozen
      await token.unfreezeAccount(userA.address);
      await send(userA, userC.address, ethers.parseUnits("50", 18), userB.address);
      expect(await token.balanceOf(userC.address)).to.equal(ethers.parseUnits("50", 18));
    });

    it("Should allow active users to burn tokens and block frozen users", async function () {
      await expect(token.connect(userA).burn(ethers.parseUnits("100", 18)))
        .to.emit(token, "TokensBurned");
      expect(await token.balanceOf(userA.address)).to.equal(ethers.parseUnits("900", 18));

      await token.freezeAccount(userA.address, REASON_OTHER);
      await expect(
        token.connect(userA).burn(ethers.parseUnits("50", 18))
      ).to.be.revertedWith("Sender account is frozen");
    });

    it("Should pause and unpause all token activity globally", async function () {
      await token.pause();
      await expect(
        send(userA, userB.address, ethers.parseUnits("100", 18))
      ).to.be.revertedWith("Token transfers are paused");

      await token.unpause();
      await send(userA, userB.address, ethers.parseUnits("100", 18));
      expect(await token.balanceOf(userB.address)).to.equal(ethers.parseUnits("1100", 18));
    });
  });
});
