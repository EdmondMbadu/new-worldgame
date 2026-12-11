import { CommonModule } from '@angular/common';
import { NgModule } from '@angular/core';
import { ReactiveFormsModule } from '@angular/forms';
import { RouterModule } from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';

import { LabSidebarComponent } from '../components/navbar/lab-sidebar.component';
import { NavbarComponent } from '../components/navbar/navbar.component';

@NgModule({
  declarations: [NavbarComponent],
  imports: [LabSidebarComponent, CommonModule, ReactiveFormsModule, RouterModule, TranslateModule],
  exports: [NavbarComponent],
})
export class NavbarModule {}
