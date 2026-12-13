import { Component, ElementRef, inject, Input, OnDestroy } from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { FormsModule, FormControl, Validators } from '@angular/forms';
import { TranslateModule } from '@ngx-translate/core';
import { Subscription, timeout } from 'rxjs';
import { User } from '../../models/user';
import { AuthService } from '../../services/auth.service';

export interface Contact {
  email: string;
  label?: string;
  avatar?: string;
  suggested?: boolean;
}

export function memberContact(user: User): Contact {
  return {
    email: (user.email || user.emailLower || '').trim().toLowerCase(),
    label: [user.firstName, user.lastName].filter(Boolean).join(' ').trim(),
    avatar: user.profilePicture?.downloadURL || user.profilePicPath,
  };
}

export type Role = 'team' | 'reviewers';
export interface ContactList {
  members: Contact[];
  input: string;
  error: string;
}

@Component({
  selector: 'app-challenge-people',
  templateUrl: './create-solution-steps.component.html',
  styleUrl: './create-solution-steps.component.css',
  imports: [FormsModule, TranslateModule, NgTemplateOutlet],
})
export class CreateSolutionStepsComponent implements OnDestroy {
  @Input({ required: true }) lists!: Record<Role, ContactList>;
  @Input({ required: true }) owner = '';
  @Input() loading = false;
  @Input() unavailable = false;
  readonly roles: Role[] = ['team', 'reviewers'];
  private readonly host: ElementRef<HTMLElement> = inject(ElementRef);
  private readonly auth = inject(AuthService);
  readonly creator = memberContact(this.auth.currentUser || {});
  private lookup?: Subscription;
  activeRole?: Role;
  matches: Contact[] = [];
  highlighted = -1;
  message = '';

  ngOnDestroy() {
    this.close();
  }

  initials(person: Contact): string {
    const words = (person.label || person.email || '?').split(/\s+/);
    return (words[0][0] + (words.length > 1 ? words[words.length - 1][0] : '')).toUpperCase();
  }

  close() {
    this.lookup?.unsubscribe();
    this.activeRole = undefined;
    this.matches = [];
    this.highlighted = -1;
    this.message = '';
  }

  search(role: Role) {
    this.close();
    const list = this.lists[role];
    const term = list.input.trim().toLowerCase();
    if (list.error || term.length < 2 || /[,;]/.test(term) || (term.includes('@') && /\s/.test(term))) return;
    this.activeRole = role;
    this.message = 'looking';
    this.lookup = this.auth.searchUsers(term, 8)
      .pipe(timeout(5000))
      .subscribe({
        next: (users) => {
          const unique = new Map<string, Contact>();
          for (const user of users) {
            const person = memberContact(user);
            if (person.email && !this.conflict(role, person.email)) unique.set(person.email, person);
          }
          const highlighted = this.matches[this.highlighted]?.email;
          this.matches = [...unique.values()].slice(0, 5);
          this.highlighted = this.matches.findIndex(person => person.email === highlighted);
          this.message = this.conflict(role, term) || (this.validEmail(term) ? 'byEmail' : 'noMatch');
        },
        error: () => (this.message = 'searchFailed'),
      });
  }

  private conflict(role: Role, email: string): string {
    if (email === this.owner || this.lists[role].members.some((person) => person.email === email))
      return 'duplicate';
    const other = this.lists[role === 'team' ? 'reviewers' : 'team'];
    return other.members.some((person) => person.email === email) ? 'otherRole' : '';
  }

  private validEmail(email: string) {
    return /@.+\..+/.test(email) && !Validators.email(new FormControl(email));
  }

  commit(): boolean {
    for (const role of this.roles) {
      if (!this.add(role)) return false;
    }
    return true;
  }

  select(role: Role, person: Contact) {
    this.lists[role].input = person.email;
    this.add(role);
    this.input(role)?.focus();
  }

  add(role: Role): boolean {
    const list = this.lists[role];
    list.error = '';
    const entries = [
      ...new Set(
        list.input
          .trim()
          .toLowerCase()
          .split(/[\s,;]+/)
          .filter(Boolean),
      ),
    ];
    for (const email of entries) {
      list.error = this.validEmail(email) ? this.conflict(role, email) : 'invalidEmail';
      if (list.error) {
        this.close();
        this.input(role)?.focus();
        return false;
      }
    }
    const added: Contact[] = entries.map((email) => this.matches.find((m) => m.email === email) || { email });
    list.members.push(...added);
    list.input = '';
    this.close();
    // Pasted addresses and fast Enter presses can bypass the live directory results.
    const unresolved = added.filter((person) => person.label === undefined);
    if (unresolved.length) void this.resolveContacts(unresolved);
    return true;
  }

  private async resolveContacts(contacts: Contact[]) {
    try {
      const users = await this.auth.getUsersByEmails(contacts.map((person) => person.email));
      const profiles = new Map(users.map(memberContact).map((person) => [person.email, person]));
      for (const contact of contacts) {
        const profile = profiles.get(contact.email);
        if (profile) Object.assign(contact, profile);
      }
    } catch {
      // Email invitations also work when no profile is available.
    }
  }

  keydown(event: KeyboardEvent, role: Role) {
    if (event.isComposing) return;
    const key = event.key;
    if (key === 'Escape') {
      this.close();
      return;
    }
    if (this.matches.length && (key === 'ArrowUp' || key === 'ArrowDown')) {
      event.preventDefault();
      const count = this.matches.length;
      this.highlighted =
        key === 'ArrowDown'
          ? (this.highlighted + 1) % count
          : this.highlighted <= 0
            ? count - 1
            : this.highlighted - 1;
      this.host.nativeElement
        .querySelector('#' + role + '-option-' + this.highlighted)
        ?.scrollIntoView({ block: 'nearest' });
      return;
    }
    const text = this.lists[role].input;
    if (!['Enter', ',', ';'].includes(key) && !(key === ' ' && this.validEmail(text.trim()))) return;
    event.preventDefault();
    if (key === 'Enter' && this.highlighted >= 0) {
      this.select(role, this.matches[this.highlighted]);
    } else if (key === 'Enter' && this.matches.length && !text.includes('@')) {
      // Do not silently choose between people with similar names.
      if (this.matches.length === 1 && this.lookup?.closed) this.select(role, this.matches[0]);
      else this.highlighted = 0;
    } else this.add(role);
  }

  private input(role: Role) {
    return this.host.nativeElement.querySelector<HTMLInputElement>('#' + role);
  }

  remove(role: Role, index: number) {
    this.lists[role].members.splice(index, 1);
    for (const key of this.roles) this.lists[key].error = '';
  }

  edit(role: Role, index: number) {
    const list = this.lists[role];
    if (list.input.trim() && !this.add(role)) return;
    list.input = list.members[index].email;
    this.remove(role, index);
    const input = this.input(role);
    input?.focus();
    requestAnimationFrame(() => {
      if (input && document.activeElement === input) input.select();
    });
  }
}
