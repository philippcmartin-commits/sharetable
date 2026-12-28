# Automations

An automation does something when something happens, again and again. It stands in the list under **Automations** in the menu of a base.

At the top stands what starts it, the trigger:

- **When a record matches conditions** — a record that begins to match; one that already matches doesn't count.
- **When a record is created**, **When a record is changed**, or **When one field changes from something to something**.
- **When a record comes into a view**.
- **When a form is sent**.
- **When a button is clicked** — a button field of a record.
- **At certain times** — every few minutes, every day, on weekdays, once a month or only once.
- **When somebody comments** or **When somebody reacts to a comment**.

Below the trigger stand the steps: **Find records**, **Create a record**, **Change a record**, **Delete a record**, **Notify people**, **Send an email**, **Sort a list**, **Only if …**, **Repeat for each**, and **Run a script**. Emails and scripts are only there for whoever has the right for them. What the two steps for messages do stands under *Messages from automations*. A text in a step can take values from the steps before it.

## Draft, test, publish

What you build is a draft at first: "Nothing runs until you publish it." **Test** tries it with a record of your choice — a test changes real data, and it says so before it starts. The result stands at each step. **Publish** makes it live; **Publish and switch on** for one that is off, **Switch off** stops it, **Go on** starts it again after a pause.

An automation can pause itself: "Paused, because it ran too often." Then nothing runs until somebody looks at it.

## History

**History** (the runs of a base) shows every run: how it went, the error with a way to its step, what each step read and gave. A run is drawn with the version that ran, even if the automation is another one today. A failed run tells the people chosen for it, in their notifications. How long the log stays sets an admin.

Whoever may build automations of a base sees every record of it with them.
