import {readFileSync,writeFileSync} from 'node:fs';
const base=readFileSync('dist/auth/production-setup.html','utf8');
const pages=[
 ['administrator','Administrator','Hospital administration','Manage your hospital and team','For Super Admin, Hospital Admin and verified Doctor + Hospital Admin accounts.','Email or employee ID / username','Use your existing administrator email or employee ID / username.','Use the same account credentials. Hospital Admin access must already be approved. For help, contact your hospital administrator.'],
 ['staff','Staff','Clinical workspace','Care for your patients','For doctors, nurses and other staff invited by email.','Staff email','Use the email on your hospital invitation.','Ask your hospital administrator for help with your invitation or password.'],
 ['patient','Patient','Patient portal','Your health in one place','Create one account, connect to hospitals, request appointments and view your own verified health records.','Patient email','Use the email registered with your hospital.','Verify your email to create an account. Each hospital must verify your identity before sharing records.'],
 ['employee','Employee','Employee workspace','Your hospital workday','Use the employee account created by your hospital. No email address is required.','Employee ID or username','Enter the ID or username your hospital assigned.','Ask your hospital administrator for your username or a password reset.']
];
for(const [path,role,section,heading,summary,label,hint,help] of pages){
 const employee=path==='employee',administrator=path==='administrator';
 const field=employee?'login-username':'email';
 const mode=employee?'employee':administrator?'administrator':'email';
 const form=`<form id="login" hidden data-role-title="${role} sign in">
 <h2>${section}</h2>
 <input id="login-mode" type="hidden" value="${mode}">
 <div id="email-login-fields"${employee?' hidden':''}><label for="email">${employee?'Email':label}</label>
 <input id="email" type="${administrator?'text':'email'}" placeholder="${administrator?'Email or employee ID / username':'name@example.com'}" maxlength="254" autocomplete="username" autocapitalize="none" spellcheck="false" ${employee?'disabled':'required'}></div>
 <div id="employee-login-fields"${employee?'':' hidden'}><label for="login-username">Employee ID or username</label>
 <input id="login-username" maxlength="48" autocomplete="username" autocapitalize="none" spellcheck="false" placeholder="Enter your employee ID or username" ${employee?'required':'disabled'}></div>
 <label for="password">Password</label><input id="password" placeholder="Enter password" type="password" required autocomplete="current-password">
 <button class="primary full" type="submit">Sign in as ${role.toLowerCase()}</button>
 ${path==='patient'?'<button class="secondary full" id="patient-register-start" type="button">Create patient account</button>':''}
 <details><summary>Need help signing in?</summary><p>${help}</p></details>
 <p><a href="/#sign-in">Choose another sign-in page</a> · <a href="/auth/demo/">Try demo portal</a></p></form>`;
 const page=base
 .replace(/<header class="access-brand">[\s\S]*?<\/header>/,`<header class="access-brand"><strong>KPM Health Care</strong><h2>${heading}</h2><p>${summary}</p><div><strong>Protected access</strong><p>Only your assigned permissions apply. Sign out before leaving a shared device.</p></div></header>`)
 .replace('id="page-heading">Welcome back','id="page-heading">'+role+' sign in')
 .replace('Sign in to your authorized workspace.',hint)
 .replace(/<form id="login" hidden>[\s\S]*?<\/form>/,form);
 if(!page.includes('data-role-title=')||!page.includes('id="'+field+'"')||page.includes('<select id="login-mode"'))throw Error('Invalid role template');
 writeFileSync('dist/auth/'+path+'.html',page);
}
