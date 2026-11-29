# Why Aurora Electrons isn't on the Aurora 4x forums

*Written by MatsorBrowncoat, author of Aurora Electrons. Last updated 29 November 2026.*

On 12 November 2026 I posted a thread on the Aurora forums about the anti-modding measures in Aurora v3.x. Within the hour Steve (AuroraSteve), Aurora's developer and the forum's administrator, had deleted it. After a short private exchange my account was suspended and the Aurora Electrons thread was removed. On 25 November the account was deleted, along with all of my posts. On 29 November my announcement of Electrons 3.3.0 was removed from r/aurora.

Steve has since described that exchange publicly twice. This page sets out what I posted, what was said in private, and where his description differs from the record. The full texts are at the bottom, so every quotation can be checked.

Steve owns the forum and pays for it, and he decides who posts there. This page doesn't contest that. It exists because people have asked where the Electrons thread went, and because one statement in his account, that I admitted to trying to generate public pressure, is not true.

## Timeline

<details>
<summary>Show the timeline</summary>

| When | What happened |
|---|---|
| 7 May 2026 | Steve publishes [Mods and v3.0](https://aurora4x.com/t/mods-and-v3-0/510), announcing that features will stop working when mods are detected. |
| 1–10 November 2026 | Aurora v3.0, v3.1, v3.2 and v3.3 are released. |
| 10–12 November 2026 | I file [five bug reports](#record-bug-reports) in the v3.3.0 bug thread. Steve answers each one inline. |
| 12 November, 19:28 | I post [“Anti-modding measures in v3.x: an opinion and a thread”](#record-post) in General Discussion. |
| 12 November, before 20:20 | Steve's [first private message](#record-private-messages). By then he has deleted the thread and silenced my account. |
| 12 November, 20:20 | [My reply](#record-private-messages). |
| 12 November, between 20:20 and 21:19 | Steve's [second private message](#record-private-messages). |
| 12 November, 21:19 | [My second reply](#record-private-messages). |
| 12 November, between 21:19 and 22:21 | My account is suspended. The [automated email](#record-suspension-email) gives the end as 15 November, 21:47. |
| 12 November, 22:21 and 22:43 | I [ask Steve on Discord](#record-discord) what feedback the suspension refers to. No reply. |
| 13 November, by 00:40 | The Aurora Electrons thread is gone from the forum. Another member asks in a forum chat channel what happened to it. |
| 13 November, 00:55 | Steve answers in that chat channel with [his account of the exchange](#record-chat-message). |
| 13 November, from 07:33 | In a public thread, a member asks what happened to the Electrons thread and why I was banned. |
| 13 November, 11:31 | Steve gives a second account of the exchange in [that thread](https://aurora4x.com/t/where-can-i-find-something-like-aurora-elections-that-works/906/17) ([text](#record-thread-post)). |
| 13 November, 11:37 | The member asks whether there is a rule against talking about mods. |
| 13 November, 11:41 | Steve [replies](#record-other-member) that the member shares my city and ISP. The member is suspended, and later reinstated. |
| 13 November, 12:58 | I [state on Discord](#record-other-member) that the account is not mine. |
| 13 November, 14:46 | I [ask Steve on Discord](#record-discord) whether the suspension is now permanent, and whether the Electrons thread was deleted or hidden. No reply. |
| 15 November, 22:55 | About an hour after the end time in the email, I still cannot log in. I [ask Steve on Discord](#record-discord) for an export of my account data. |
| 19 November, 12:54 | Steve [temporarily lifts the suspension](#record-discord) so that I can download my data. My profile now shows me as silenced until 26 November. |
| 19 November, 13:55 | I download my posts and [ask him to reconsider](#record-discord) the full suspension. No reply. |
| 25 November, after about 16:00 | My account is deleted, along with all of my posts. |
| 28 November | I release Aurora Electrons 3.3.0 and [announce it on r/aurora](#record-reddit). |
| 29 November, 14:08 | The post is removed, with a moderation message citing harassment and “long diatribes on GitHub”. |
| 29 November, 14:20 | I ask the moderators to restore it. |
| 29 November, 17:11 | [The moderators reply](#record-reddit) that this page is harassment, and that the tool has been removed because of my conduct and because it writes to the database. |
| 29 November, 17:31 | [I ask](#record-reddit) that a moderator who isn't involved review the removal, and where the tool stands. |
| 29 November, 22:16 | [The moderators answer](#record-reddit) that the tool is banned from r/aurora until four conditions are met, one of which is removing this page. |
| 29 November, around 22:35 | [I reply](#record-reddit) that the answer doesn't say whether the review happened or who wrote it, and that I have nothing further to add. |

</details>

## The post

After running into failures in my own game, I inspected the relevant code and found that Aurora changes its behaviour when it detects a modification. The post listed five effects:

- The Commander lists come up empty.
- The Economics window does not restore its position, and the Fleet window stops loading early.
- Adding shipyard tasks is blocked.
- Fleet standing orders and automatic commander assignment are suppressed.
- The button for creating an industrial production project becomes unresponsive.

It also said that the suppression of standing orders and commander assignment can begin many turns after a mod is loaded, and that I had not found any of this documented in the release notes for v3.0 to v3.3.

The post left out what triggers each effect and how the detection works. It said that Steve owes nobody mod support and that declining to investigate problems from modified games is reasonable. It asked for three things: documentation of the affected features, an explicit warning or a refusal to run in place of silent degradation, and marking modified saves as unsupported.

For the record, I modify my own copy of Aurora. Those modifications are private, and I have only ever shared them privately. I have no involvement in the public AuroraPatch mods.

## Why a public thread

I considered writing to Steve privately first, and several people I consulted suggested it. Their experience of Steve and their feelings towards him differ from mine. I expected a private message to be shrugged off, or to provoke a gut reaction.

I gave Steve my reasons for posting publicly in the private exchange. I prefer our interactions to be public, and the thread did two things at once: it told players that these measures are active in the current release, and it opened a discussion about them. Steve reads that choice as an attempt to pressure him. That was not my reason, and I never said it was.

## The private exchange

The exchange was four messages on 12 November, two from each of us. The complete text is in [the record](#the-record) below.

Steve's first message said that his view on mods has been clear for years and will not change, and that he had silenced my account “for a couple of weeks”. It also said:

> **AuroraSteve, private message 1**
>
> I am particularly annoyed you would start publishing details on anti-modding measures in the forum.

I replied that the post had not asked him to change his mind, and repeated its three requests.

His second message said a private message “would have been the obvious way” to ask, and continued:

> **AuroraSteve, private message 2**
>
> A grandstanding post on the forum was absolutely the worst possible option, unless your goal was to pressure rather than persuade, and I am sure you knew that.

He then quoted his May post again, including this sentence:

> **AuroraSteve, quoting his post of 7 May 2026**
>
> Ultimately though, anyone running mods is never going to know whether something is being corrupted in the background so, given the time investment in a campaign, the safe option becomes not to use them.

In my second reply I explained why I had not written to him privately. I said in the same sentence that I was being blunt, and apologised for it in advance:

> **MatsorBrowncoat, private message 2**
>
> As far as messaging you directly about it I don’t want to be too blunt so I apologize in advance, but I don’t trust you, and my choice would be to engage with you personally as little as possible, but now this is the only avenue. I prefer our interactions when they are public, and I have always extended my greatest respect. For that reason I chose the best option I saw available that served both as a disclosure to the community that you opted knowingly to not make and as a respectful argument and discussion thread.

## The suspension

After that reply I received the forum's automated suspension email. It gave the end date as 15 November 2026, 21:47, and the reason as “Would not listen to staff feedback”. Below the reason it quoted my sentence about trust, followed by Steve's comment:

> **AuroraSteve, in the suspension email**
>
> OK, well if that is your opinion of me, I see no point in spending my own time and money allowing you to disrupt a generally happy community

My public profile on the forum gave different reasons. A screenshot taken on 13 November shows the suspension reason as “Too combative”, and a separate silence until 23 November 2026, 9:00 am, with the reason “Going against clear forum rules”. When the suspension was temporarily lifted on 19 November, my profile showed the silence running until 26 November. The forum's [community guidelines](https://aurora4x.com/guidelines), as they stood on 19 November 2026, contain no rule about mods or about discussing them. They describe themselves as “not hard and fast rules”, and they also say that moderators “reserve the right to remove any content and any user account for any reason at any time”.

That evening I asked Steve on Discord what feedback was meant, and whether trusting or liking him is a requirement for being on the forums. I received no reply.

The Aurora Electrons thread was removed the same night. By 00:40 another member was asking in a forum chat channel what had happened to it. Apart from the anti-modding thread itself, it was the only content of mine removed at that point; my bug reports stayed on the forum. On 13 November I asked Steve on Discord whether the suspension was now permanent and whether the thread had been deleted or hidden. I received no reply to that either.

On 15 November at 22:55, about an hour after the end time given in the email, I still could not log in. I wrote to Steve on Discord that I assumed the suspension was permanent, and asked for an export of my account data. I had received no email about any change to the suspension.

Steve replied on 19 November that he had “temporarily unsuspended the account for a few days” so that I could download what I needed, and offered to delete my data afterwards if I wanted. I downloaded my posts, thanked him, and asked him to reconsider the full suspension. He did not reply.

On 25 November, some time after 16:00, my account was deleted, along with all of my posts. That includes the bug reports. I had told Steve on 19 November that he did not need to delete the account or its data.

## The other suspended member

On the morning of 13 November a forum member asked, in [a public thread](https://aurora4x.com/t/where-can-i-find-something-like-aurora-elections-that-works/906), what had happened to the Electrons thread and why I had been banned. They called the suspension “a little too arbitrary”, and at 11:37 asked whether there is a rule against talking about mods. Four minutes later Steve replied:

> **AuroraSteve, same thread, post 19, 13 November 2026, 11:41**
>
> You know, its probably just an amazing coincidence, but you live in the same Italian city and use the same ISP as the person you are extremely keen to defend.

That member's account was then suspended, with the reason shown on their profile as “Consumed disproportionate amounts of staff time”. The suspension has since been lifted; I don't know when.

That account is not mine, and I said so on Discord the same day. I don't know who the member is. I have known, or known of, a handful of people in my area who played Aurora, and I am not in touch with any of them.

A member's city and ISP are details that come from IP address records, which only forum staff can see. The same guidelines tell everyone on the forum: “Don’t harass or grief anyone, impersonate people, or expose their private information.”

## Steve's public account, compared with the record

Steve has answered questions about the missing Electrons thread twice: in a forum chat channel in the early hours of 13 November, and in [this thread](https://aurora4x.com/t/where-can-i-find-something-like-aurora-elections-that-works/906/17) later that morning. Both texts are reproduced in full in [the record](#the-record). Much of what they say is accurate. I did post a long thread, he did delete it and write to me, and I did tell him I don't trust him. The points below are where his account and the record part ways, along with one where they agree.

| What Steve wrote | What the record shows |
|---|---|
| “admit to trying to generate public pressure against that position” (thread post) | I made no such admission. Steve raised pressure as a possibility in his second private message. My reply, quoted above, gave my reasons for posting publicly, and pressure was not among them. Steve's own chat message, written the same night, reports the same exchange as a conditional: a PM would have been more appropriate “unless he was trying to create public pressure”. |
| “repeatedly argue against my long-standing and very public position” (thread post) | My account on the current forum dates from 5 October 2026. Its public record was 22 posts: 16 in the Electrons thread, five bug reports, and the one post on this subject. My two private messages were replies to messages he sent me. Steve's first private message also mentions past comments of mine on Discord. I had no earlier exchange with him on this subject there, so that post and those two replies are all there is. |
| “tell me I am untrustworthy” (thread post) | I wrote “I don't trust you”, in a private message, in answer to his point that I should have written to him privately. This description is accurate in substance. |
| “trying to trigger a debate on my long-standing and very public position on mods” (chat message) | The thread did invite discussion. Its subject was narrower than his position on mods: the current release disables features when it detects a modification, and the release notes don't say so. |
| “He argued his position again.” (chat message) | My reply said the post had not asked him to change his mind, and listed its three requests. The full text is below. |
| “In general, I respond to people in the same way as they approach me.” (thread post) | The full text of my post and my two messages is below. In the two days before the post I filed five bug reports in the v3.3.0 thread, the last on the morning of 12 November. Steve answered each one inline, and four are marked as fixed for v3.3.1. |
| “I can just mute the turbulent priest and move on with my life.” (thread post) | The email announced a three-day suspension. When I asked for my data after it should have ended, Steve described lifting it as temporary. On 25 November the account was deleted with all of its posts. The removed posts include the Electrons thread, which the chat message describes as something that “generally helped people, it didn't modify anything and there was no drama involved”. |

### What the account leaves out

- What the thread reported: that Aurora disables features without telling the player, in some cases many turns after a mod was loaded, and that this is not in the release notes. Neither of Steve's messages mentions it.
- That the thread listed effects only and left out the triggers and the detection methods.
- That the thread accepted his right not to support mods, and asked for documentation, an explicit warning and save marking.
- That the reason given for the suspension was a sentence from a private message.
- That the suspension was announced as lasting three days.

### What was mine

These choices were mine, and readers can weigh them:

- I inspected the game's code to find out why my game was failing.
- I posted publicly when I could have written to Steve privately.
- I told Steve, in a private message, that I don't trust him.

## The Reddit post

On 28 November 2026 I released Aurora Electrons 3.3.0 and announced it on r/aurora, under the title “[Utility] Aurora Electrons 3.3.0 - Aurora 3.3 alignment and new guides”. The post listed the changes in the release, linked to the release notes on GitHub, and invited feedback there or in GitHub Discussions. It did not mention mods, the forums or Steve. The release notes it linked to carry a link to this page.

By the time it was removed, eight other members had commented and I had replied eight times, all about the tool. None of those comments mentions Steve, the dispute or this page.

The post was removed on 29 November at 14:08, with this message:

> **u/aurora-ModTeam, the moderators' shared account**
>
> r/aurora does not allow harassment. Long diatribes on GitHub against the person creating the game really don't help the situation.

The message comes from the moderators' shared account, so it does not show which moderator removed the post. The subreddit's moderator list, as shown on 29 November, includes an account flaired “AuroraSteve” (u/SteveRT4077).

At 14:20 I wrote to the moderators that there is no harassment and no diatribe, and asked them to restore the post. They replied at 17:11:

> **r/aurora moderators**
>
> You were warned many times against trying to create public pressure against a stance by the developer you don't like. The page below on Github is just the latest episode. You are completely entitled to your opinion, but the mods are also entitled to hide or remove confrontational content. By this point, it is just harassment and everyone except you recognizes that.
>
> https://github.com/rubybrowncoat/Aurora-Electrons/blob/master/disclosure/aurora-4x-forums.md
>
> The tool was previously allowed on Aurora 4x and Reddit. It has been removed due to your own conduct, plus it now writes to the database, which is expressly against the rules on mods.

The reply gives a second reason besides my conduct: that the tool “now writes to the database”. Aurora Electrons has one action that writes to a save, the Galaxy Map's Save positions button, which stores the map layout after a confirmation. It is not new. It has been part of the tool since v0.11.0, which I announced on the Aurora forum on 12 October 2026 with the sentence “Save positions writes the new layout to AuroraDB.db.” Steve's chat message, written a month later, describes the tool as one that “didn't modify anything”.

I replied at 17:31. Steve is a party to this dispute and is on the moderator list, so I asked that a moderator who isn't involved review the removal and the reply, and said that I don't know who wrote it. I also said that the only warning I know of is Steve's private message of 12 November, and asked whether the tool is barred from the subreddit altogether or only posts that lead to this page.

The moderators answered at 22:16. Aurora Electrons is banned from r/aurora until four things are done:

- **A.** Remove any code that saves to the database.
- **B.** Remove this page.
- **C.** Accept the rules on modding, “without further attempts to generate public pressure on the developer”.
- **D.** Resolve the tool's standing on the main forums, where it “is currently not permitted”.

On the database, the answer says: “While it saved before, that wasn't noticed until your recent actions drew more attention to Electrons.” On this page, it says: “Even if it is entirely true and unbiased, it changes nothing, causes bad feeling and is plainly 'harassment'”.

The answer does not say who wrote it, or whether a moderator who isn't involved reviewed the removal. It does not point to any earlier warning. It ends by saying that further responses arguing against the rules, or against the developer's stance, will not be answered.

I replied a few minutes later that I had asked for a review by a moderator who isn't involved, that the answer doesn't say whether that happened or who wrote it, and that I had nothing further to add.

The full post, all five messages and the subreddit's rules are in [the record](#record-reddit).

## Aurora Electrons now

Aurora Electrons is a general-purpose observation utility for Aurora 4x C#. It reads the Aurora database and shows information about a game, such as production queues, mineral forecasts and colony planning. One command, the map's Save Positions, writes system coordinates back to the database after confirmation; everything else only reads. Steve's chat message describes Electrons as something that “generally helped people”.

The forum thread ran from 8 October to 10 November 2026 and held 16 posts of mine: release announcements, walkthroughs and replies to bug reports. It now returns a 404. Source code, releases and the issue tracker are in [this repository](https://github.com/rubybrowncoat/Aurora-Electrons). Version 3.3.0 was released on 28 November 2026. Ideas, questions and feedback go in [GitHub Discussions](https://github.com/rubybrowncoat/Aurora-Electrons/discussions).

## A request

Please don't raise this with Steve, or on the forum, Discord or Reddit, on my behalf. This page is a record for people who ask what happened, and I'm not asking anyone to take it further.

## The record

My own forum posts and messages are copied from the data export I downloaded from the forum on 19 November 2026. The export holds only my own posts. Steve's private messages are transcribed from screenshots of the thread, which show the date but not the time. The Discord messages are copied from Discord. Steve's chat message and his two thread posts are as they stood on the forum on 19 November 2026.

As of 19 November 2026, the anti-modding thread (topic 1416) and the Electrons thread (topic 1177) both return a 404. My account and the rest of my posts were deleted on 25 November.

<a name="record-post"></a>

<details>
<summary>The post: “Anti-modding measures in v3.x: an opinion and a thread” (12 November 2026, 19:28)</summary>

> **Anti-modding measures in v3.x: an opinion and a thread**
>
> @AuroraSteve, I'd like to open a frank discussion about the anti-modding measures themselves with you and the community, while avoiding reopening disputes about particular modders and past disagreements.
>
> Aurora is your hobby project, distributed free. You owe nobody mod support, compatibility, source code, or features you don't want to build, and investigating problems introduced by someone else's modifications is a cost you shouldn't have to bear if you don't want to. What I want to discuss is much narrower: the difference between declining to support a modified game and making it malfunction when a modification is detected. After running into failures in-game, I inspected the relevant code.
>
> **What stops working**
>
> When the game detects a modification, it changes its own behaviour in these ways:
>
> - The Commander lists come up empty.
> - The Economics window does not restore its position, and the Fleet window stops loading early.
> - Adding shipyard tasks is blocked.
> - Fleet standing orders and automatic commander assignment are suppressed.
> - The button for creating an industrial production project becomes unresponsive.
>
> I've left out what triggers each effect and how the detection works, so that this post doesn't double as a guide to bypass them.
>
> The suppression of standing orders and commander assignment also doesn't necessarily begin when a mod is loaded. It can switch on at some later turn, so automation can work for a while and then stop, without the player having changed anything.
>
> Detecting a modification does not establish that standing orders or commander assignment have been changed or broken; an interface-only modification can trigger restrictions on unrelated gameplay. And those two systems exist so that players don't have to supervise every action. Suppressing them leaves expected tasks undone while the player keeps making decisions on the assumption that automation is running.
>
> **"Then don't use mods"**
>
> Not using mods avoids these effects, but explaining how to avoid a penalty doesn't establish that the penalty is warranted.
>
> Silent penalties work against the support goal: a player who doesn't know why standing orders stopped can only report it as a bug, and that report is harder to diagnose than one from a save marked as modified. A clear refusal to proceed would tell players where they stood. Allowing play to continue while silently suppressing automation gives them just another potential explanation for unexpected behaviour: not an ordinary bug, their own mistake, or a mod incompatibility, but a restriction imposed by the original game. The delayed onset makes that harder still, because the restriction can begin long after the mod was installed and used. A player can accept responsibility for failures their modifications cause; failures introduced to discourage those modifications are a different matter.
>
> **Support and deterrence**
>
> Your [bug-reporting instructions for v3.2.0](https://aurora4x.com/t/bug-reporting-for-v3-2-0/1334) already require players using mods to reproduce problems in the unmodified game. That is a completely reasonable boundary, and the detections you already make could help you reinforce it: mark a save as having been used in a detected modified environment, retain that history after the mod is removed, and decline to investigate that save unless the issue can be reproduced independently in an unmodified game. This wouldn't catch every modification or stop determined tampering, and it would take development work of its own. But it would make the unsupported status explicit and give you an additional basis for declining those reports.
>
> These alternatives are not equivalent, and I don't want to pretend they are. Gameplay penalties may discourage modding altogether, which means fewer modified installations and possibly fewer support requests. But that extra deterrence falls on players who would never submit a mod-related bug report. The people able to write executable mods are also the people best placed to find and remove these checks, so the penalties land mostly on players who only installed someone else's mod. Avoiding unnecessary support work is legitimate; impairing the campaigns of people who ask for no support goes further than that goal requires. An escalating set of checks and countermeasures also costs development time and adds places for bugs to appear, and that belongs in the comparison too.
>
> v3.0 also removed much of the reason to use AuroraPatch in the first place, by bringing colours and themes into AuroraConfig, and I appreciate that. With less demand for mods, there is less for the penalties to deter.
>
> **Creative control**
>
> Your [Mods and v3.0](https://aurora4x.com/t/mods-and-v3-0/510) post also explained that substantial changes to your personal creation make you uncomfortable, while distinguishing those from aesthetic changes, so I recognise that the objection isn't only about maintenance.
>
> But protecting the official game and controlling someone's private experience are different things. A local interface change or an experiment with a mechanic does not, by itself, redistribute your work, claim your endorsement, or oblige you to provide support. You can disapprove, decline to support it, and ask people not to do it. Whether that disapproval justifies impairing unrelated functionality is a separate question, and creative control alone doesn't settle it.
>
> **Risk and documentation**
>
> In that post you also acknowledged that "its possible I could cause some save corruption by accident" and contemplated "more stealthy" countermeasures if the initial ones were circumvented. I'm not claiming these checks have corrupted a save, or that corruption was the intent. But accepting a risk to campaign integrity as a way of enforcing an anti-modding policy requires a justification that matches what players could lose. Even without file corruption, missed automation can affect a campaign before the player discovers what happened. It feels like a punishment.
>
> You announced the general policy publicly in May, but I haven't found these specific restrictions documented in the release notes for [v3.0](https://aurora4x.com/t/aurora-v3-0-0-patch-notes-november-1st-2026/49), [v3.1](https://aurora4x.com/t/aurora-v3-1-0-patch-notes-3rd-november-2026/1268), [v3.2](https://aurora4x.com/t/aurora-v3-2-0-patch-notes-november-5th-2026/1302/1) or [v3.3](https://aurora4x.com/t/aurora-v3-3-0-patch-notes-november-10th-2026/1335). An advance warning that modified games may malfunction isn't the same as telling players which systems are now disabled and under what conditions, and explaining the affected features and what happens after a mod is removed wouldn't require publishing bypass instructions.
>
> **But what am I asking, exactly?**
>
> Aurora and the people who play it mean a great deal to me, and I appreciate the work you share with all of us. That appreciation doesn't require agreement with every decision, just as my disagreement doesn't oblige you to accommodate my preferences.
>
> But I would ask you to:
>
> 1. Document the affected features, the triggering conditions, and any persistent consequences.
> 2. Remove silent gameplay degradation and make detection explicit. If letting a modified session continue is unacceptable to you, a clear refusal to proceed is still preferable to hidden restrictions.
> 3. Use detection to identify unsupported saves, while keeping the requirement that reported bugs be reproduced in an unmodified game.
>
> That leaves me with three questions:
>
> - What support problem would remain after rejecting flagged saves and requiring a clean reproduction, and how much of it would gameplay penalties actually prevent?
> - What does silently disabling automation achieve beyond deterring modifications through the possibility of an unreliable campaign, and why is that worth the cost to players who would never ask you to support their mods?
> - Where do you draw the line between preserving your vision for the game and enforcing that vision on someone's private experience?
>
> Would you consider replacing these penalties with explicit warnings and unsupported-save marking, even while maintaining your opposition to executable mods?

</details>

<a name="record-private-messages"></a>

<details>
<summary>The private messages, 12 November 2026</summary>

**1. AuroraSteve, before 20:20**

> I've made my feeling on this topic EXTREMELY clear for YEARS!. I am not going endlessly round and round in circles debating this, just because you disagree with it. I am NOT going to change my view on this and it is plainly NOT just about fixing problems caused by others - Read the post I made on this topic explaining my views very clearly.
>
> I have seen your past comments on Discord on this topic and know your views. I am providing a free game and paying for forums to discuss it. I ask nothing in return except for some respect for my wishes. I refuse to constantly defend myself because someone can't accept the answer I gave the previous fifty times I was asked.
>
> I am particularly annoyed you would start publishing details on anti-modding measures in the forum.
>
> If you can't play Aurora without modding, then by all means mod your own copy at home (or better still, create your own game and make it available for other people to mod), but do not discuss on these forums, or publish details here.
>
> If you can't accept that, then please leave the forums. I have silenced your account for a couple of weeks, because I am getting absolutely sick of dealing with this.

**2. MatsorBrowncoat, 20:20**

> The post didn't ask you to change your mind or do anything more than you are doing now.
>
> It did ask a couple of different things that I will reiterate here:
>
> - Please document the affected features, the fact that active ananti-modding checks exist in the game, and any persistent consequences that may arise from using mods. This is going to become especially important when you have to escalate these anti-modding measures to a higher level. People are already circumventing them publicly (not me) and you clarified the end result of that.
>
> But preferably:
>
> - Remove silent gameplay degradation and make detection explicit. If letting a modified session continue is unacceptable, a clear refusal to proceed is much preferable to hidden restrictions.
> - Use the detection to clearly identify unsupported saves, while keeping the requirement that reported bugs be reproduced in an unmodified game.
>
> Please consider these options instead, while maintaining your clear opposition to executable mods.

**3. AuroraSteve, between 20:20 and 21:19**

> I have already publicly explained my rationale (see below - again). If you wanted to ask about it then a PM would have been the obvious way to do it (as others have done). A grandstanding post on the forum was absolutely the worst possible option, unless your goal was to pressure rather than persuade, and I am sure you knew that.
>
> > C# and .NET is a very open architecture, so I am sure AuroraPatch will try to get around the various things I can do, so then I will try something more stealthy, etc.. If someone is prepared to expend enough time and effort on an ongoing basis they could temporarily succeed until I change it again. Ultimately though, anyone running mods is never going to know whether something is being corrupted in the background so, given the time investment in a campaign, the safe option becomes not to use them.

**4. MatsorBrowncoat, 21:19**

> I understand that you made a post about your intentions 6 months ago, but as I explained in my post that is quite different that letting users know that right now there are these anti-modding measures in the code and they are active.
>
> As far as messaging you directly about it I don’t want to be too blunt so I apologize in advance, but I don’t trust you, and my choice would be to engage with you personally as little as possible, but now this is the only avenue. I prefer our interactions when they are public, and I have always extended my greatest respect. For that reason I chose the best option I saw available that served both as a disclosure to the community that you opted knowingly to not make and as a respectful argument and discussion thread.
>
> I know it would have been a little difficult, but I talked with a few different people to help me refine the post to find the most conciliatory way to approach a topic that I know is fraught. The post was reasonable and respectful, it had value to the community and carried reasoned arguments. Your reaction to it, I can only accept.

</details>

<a name="record-bug-reports"></a>

<details>
<summary>My bug reports in the v3.3.0 thread, 10–12 November 2026</summary>

Five reports, each followed by the reply Steve added inline.

- 10 November: a mineral value that the release database had not picked up. “SJW: I fixed the release database instead of creating a new one - forgot that one”
- 11 November: “Tactical Map GIF export keeps exporting a previously selected star”. “SJW: Fixed for v3.3.1”
- 11 November: “New-game creation continues after SM password mismatch”. “Fixed for v3.3.1”
- 11 November: “Regenerate Minerals clears ruins from the selected body”. Steve's reply explains the intended behaviour and ends “Fixed for v3.3.1.”
- 12 November, 09:50: “Closing Select Known System does not cancel”. “SJW: Fixed for 3.3.1”

</details>

<a name="record-suspension-email"></a>

<details>
<summary>The suspension email</summary>

**Automated email from the Aurora 4x forum**

> Hello,
>
> This is an automated message from Aurora 4x to let you know that your account has been suspended until November 15, 2026, 9:47pm (UTC+01:00).
>
> Reason - Would not listen to staff feedback
>
> “I don’t trust you, and my choice would be to engage with you personally as little as possible,”
>
> OK, well if that is your opinion of me, I see no point in spending my own time and money allowing you to disrupt a generally happy community
>
> For additional guidance, refer to our community guidelines. (https://aurora4x.com/guidelines)

</details>

<a name="record-discord"></a>

<details>
<summary>Discord messages</summary>

**MatsorBrowncoat, Discord, 12 November 2026, 22:21 and 22:43**

> @AuroraSteve what feedback?
>
> Is trusting or liking you a requirement for being on the forums?
>
> (Just saw the suspension email with the detailed message, I had only seen the login denied message that said “would not listen to staff feedback”)

**MatsorBrowncoat, Discord, 13 November 2026, 14:46**

> @AuroraSteve is my forum suspension now permanent? I'm asking because the email I received about it from discourse said "your account has been suspended until November 15, 2026, 9:47pm (UTC+01:00)"; but I've noticed that the Aurora Electrons thread has been removed (or hidden because of the suspension? Only you can know), which got me wondering.

**MatsorBrowncoat, Discord, 15 November 2026, 22:55**

> @AuroraSteve I'm guessing the suspension email was inaccurate and the suspension is indeed permanent. Could you please send me an export of my aurora4x.com account data, including all posts and replies and full private-message conversations? Please include deleted posts and messages as well. I can’t log in to use the export tool while suspended. Send it to the email address associated with the account, or send me a download link privately that works without forum access. Let me know if you need more information. Thanks.

**AuroraSteve, Discord, 19 November 2026, 12:54**

> I've temporarily unsuspended the account for a few days. Please download whatever data you need. If you want me to delete it afterwards so no data is retained, please let me know

**MatsorBrowncoat, Discord, same day, 13:21 and 13:55**

> Thank you
>
> You don't need to delete the account or data. If you can, reconsider the full suspension, please. Otherwise, I have downloaded the posts I wanted to access, and you can proceed. Thanks again.

</details>

<a name="record-chat-message"></a>

<details>
<summary>Steve's chat message</summary>

Steve was replying to another member, who had asked at 00:40 whether something had happened to Aurora Electrons, since the topic and my account appeared to have been deleted. Another member quoted Steve's reply in the public thread the next morning.

**AuroraSteve, forum chat (Player Questions channel), 13 November 2026, 00:55**

> Yes, the author made a very long post on the forum, trying to trigger a debate on my long-standing and very public position on mods. He has put forth a similar perspective on the Discord in the past. I deleted the topic and sent a strong PM to explain again. He argued his position again. I explained a PM to me rather than a long post would have been more appropriate, unless he was trying to create public pressure. He stated he didn't trust me and wanted to deal with me personally as little as possible.
>
> Until now, despite knowing his position on mods in general, I was happy to allow Electrons on the forum because it generally helped people, it didn't modify anything and there was no drama involved.
>
> However, this is just a hobby and I don't need the hassle of dealing with endless arguments on the same topic - as per my posts on this same subject in the past. I am not rehashing this for the fiftieth time, when I want to focus on some further graphics updates. I don't really care if he disagrees with my long-standing position, but he can do it somewhere else. I just want some peace and quiet to enjoy my hobby - as explained many times.
>
> So I suspended the account, removed the posts and went back to actually working on the game.
>
> I think you can still access it via the Discord though.

</details>

<a name="record-thread-post"></a>

<details>
<summary>Steve's thread post</summary>

**AuroraSteve, [forum thread](https://aurora4x.com/t/where-can-i-find-something-like-aurora-elections-that-works/906/17), post 17, 13 November 2026, 11:31**

> I pay $100 per month to host the forums. If someone wishes to repeatedly argue against my long-standing and very public position, tell me I am untrustworthy and admit to trying to generate public pressure against that position, especially given my response to such pressure in the past. then I am not sure why they would expect me to support those efforts by hosting them on the forum.
>
> In general, I respond to people in the same way as they approach me. Plenty of players have convinced me to change mechanics with well-thought out and considered proposals, or just brilliant quick suggestions. Bear in mind, there are almost a thousand users on the forum. So far, I have suspended three.
>
> I am not trying to win an argument, or seek approval for my position, or maximise the number of players. I am just trying to have fun with my hobby and I don’t need the drama. Unlike Henry II, I can just mute the turbulent priest and move on with my life.

</details>

<a name="record-other-member"></a>

<details>
<summary>Steve's reply to the other member, and my statement on Discord</summary>

**AuroraSteve, [forum thread](https://aurora4x.com/t/where-can-i-find-something-like-aurora-elections-that-works/906/19), post 19, 13 November 2026, 11:41**

> You know, its probably just an amazing coincidence, but you live in the same Italian city and use the same ISP as the person you are extremely keen to defend.

**MatsorBrowncoat, Discord, 13 November 2026, 12:58**

> Just to clarify for everyone, that's not my alt. Feel free to carry on now...

</details>

<a name="record-reddit"></a>

<details>
<summary>The r/aurora post, its removal, the messages exchanged with the moderators and the subreddit's rules</summary>

**[My post on r/aurora](https://www.reddit.com/r/aurora/comments/1y7t72w/comment/19td9jrg2r41x), 28 November 2026**

> **[Utility] Aurora Electrons 3.3.0 - Aurora 3.3 alignment and new guides**
>
> *(a screenshot of the Galaxy Map)*
>
> This update includes:
>
> - **Aurora 3.3 alignment:** rules reviewed against the changes in Aurora 3.3.0 and 3.3.1.
> - **Section guides throughout the companion app**, with (hopefully) clearer help and tooltips.
> - Improved **Project Notebook** controls for managing baselines and dismissing changes.
>
> **Download and full release notes** *(a link to the release on GitHub)*
>
> Supports all Aurora 3.x saves. Feedback, bug reports and feature requests are welcome here or on GitHub Discussions!

**Moderation message from u/aurora-ModTeam on the removed post, 29 November 2026, 14:08**

> r/aurora does not allow harassment. Long diatribes on GitHub against the person creating the game really don't help the situation.

**My message to the moderators, 29 November 2026, 14:20**

> The post was removed with this message: "r/aurora does not allow harassment. Long diatribes on GitHub against the person creating the game really don't help the situation."
>
> There is no harassment and no diatribe. Please restore the post.

**The moderators' reply, 29 November 2026, 17:11**

> You were warned many times against trying to create public pressure against a stance by the developer you don't like. The page below on Github is just the latest episode. You are completely entitled to your opinion, but the mods are also entitled to hide or remove confrontational content. By this point, it is just harassment and everyone except you recognizes that.
>
> https://github.com/rubybrowncoat/Aurora-Electrons/blob/master/disclosure/aurora-4x-forums.md
>
> The tool was previously allowed on Aurora 4x and Reddit. It has been removed due to your own conduct, plus it now writes to the database, which is expressly against the rules on mods.

**My reply, 29 November 2026, 17:31**

> Thank you for the reply. I accept that the moderators decide what stays up here.
>
> Steve is a party to this dispute and is listed among [r/aurora](https://www.reddit.com/r/aurora)'s moderators. I'd ask that a moderator who isn't involved review the removal and this reply. I don't know who wrote it, and I'm not assuming.
>
> Two points of fact for whoever reviews it:
>
> The tool has one action that writes to a save: the Galaxy Map's Save positions button, which stores the map layout after a confirmation. It is not new. It has been there since v0.11.0, which I announced on the Aurora forum on 12 October, and Steve's own description of the tool a month later was that it "didn't modify anything".
>
> The only warning I know of is Steve's private message of 12 November, sent after my forum thread was deleted. I have not raised the subject on the forum or on this subreddit or on discord since, and the post you removed was a release announcement that did not mention it. If there were other warnings, please point me to them.
>
> I don't agree that the page is harassment. It is a record of what was posted and said, with the full texts, and it asks readers not to take the matter to Steve, the forum, Discord or Reddit. I understand that you see it differently.
>
> So that I know where I stand:
>
> 1. Is Aurora Electrons barred from [r/aurora](https://www.reddit.com/r/aurora) altogether, or only posts that lead to that page?
> 2. If Save positions is what makes it a mod under rule 3, would a version without it be allowed?
>
> I'll wait for an answer and won't message again in the meantime.

**The moderators' second reply, 29 November 2026, 22:16**

> As a reminder, here are the rules for r/aurora. These rules were not written by Steve.
>
> Be civil and good to one another. Remember that this is a game and we're here to have fun and support one-another. Disagreements may arise, but insults and harassment are not allowed on this subreddit. Reddit is a place for creating community and belonging, not for attacking people - particularly marginalized or vulnerable groups of people.
>
> Keep it on topic. This subreddit is about the video game Aurora4x.
>
> No modding posts (unless Steve has approved the mod). Note that it's safe to link to Mods on the official Aurora4x forum.
>
> In line with those rules, Aurora Electrons is banned from r/aurora until the following actions are taken:
>
> A) Remove any code that saves to the database. While it saved before, that wasn't noticed until your recent actions drew more attention to Electrons. Electrons will not be an 'approved mod' if it modifies the database.
>
> B) Remove the page regarding "Why Aurora Electrons isn't on the Aurora 4x forums". The 'Why' post has nothing to do with the function of the software and seems to be an attempt to 'win' an imaginary debate (see below). Even if it is entirely true and unbiased, it changes nothing, causes bad feeling and is plainly 'harassment', which is also against the r/aurora rules.
>
> C) Accept the rules on modding, as per the r/aurora rules, without further attempts to generate public pressure on the developer to change his very clear and long-standing stance on modding.
>
> D) The r/aurora rules state "No modding posts unless Steve has approved the mod". Give that Electrons is currently not permitted on the main forums, it would help considerably with respect to r/aurora if that could be resolved. Otherwise, it appears to be a 'banned mod'
>
> Please understand that this isn't a 'dispute' or debate. Forums have rules. You can choose to follow them, or not. Electrons was allowed on the forums and on Reddit because both you and the software followed those rules. It was removed because you decided not to follow the rules.
>
> Whether you think the rules are reasonable is completely irrelevant. Endlessly trying to find ways to get around the rules, or argue the rules are wrong, or try to find other outlets to air your unhappiness about the rules, does nothing except create even more bad feeling and make forums moderators less likely to be sympathetic.
>
> Ultimately, this is not a complex problem. If you want Electrons to be available on r/aurora, all you have to do is follow the r/aurora rules.
>
> Any further responses that continue to argue against the r/aurora rules, or argue that you are not breaking those rules, or argue against the stance of the developer will not be answered.

**My second reply, 29 November 2026, around 22:35**

> Noted.
>
> I asked that a moderator who isn't involved review this. Your answer doesn't say whether that happened, or who wrote it.
>
> Thank you again, I have nothing further to add.

**The comments**

The thread, as I copied it on 29 November, has ten comments from eight other members and eight replies from me. They cover what the tool does, how it runs, and feedback on the new version.

**r/aurora rules, as shown on 29 November 2026**

> 1. **Be civil and good to one another.** Remember that this is a game and we're here to have fun and support one-another. Disagreements may arise, but insults and harassment are not allowed on this subreddit. Reddit is a place for creating community and belonging, not for attacking people - particularly marginalized or vulnerable groups of people.
> 2. **Keep it on topic.** This subreddit is about the video game Aurora4x.
> 3. **No modding posts.** No modding posts (unless Steve has approved the mod). Note that it's safe to link to Mods on the official Aurora4x forum.

</details>

---

If anything on this page is inaccurate, tell me and I will correct it. The repository's [issue tracker](https://github.com/rubybrowncoat/Aurora-Electrons/issues) is the place for that.
