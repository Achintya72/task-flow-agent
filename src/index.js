import api, { route } from "@forge/api";

export function messageLogger(payload) {
  console.log(`Logging message: ${payload.message}`);
}

export async function addIssues(payload, context) {
  const { projectKey, summary, description, labels, dueDate } = payload;
  console.log(payload);
  const res = await api.asApp().requestJira(route`/rest/api/3/issue`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      fields: {
        project: { key: projectKey },
        summary,
        description: {
          type: "doc",
          version: 1,
          content: [
            {
              type: "paragraph",
              content: [
                {
                  type: "text",
                  text: description
                }
              ]
            }
          ]
        },
        issuetype: { name: "Task" },
        labels: labels.split(","),
        duedate: dueDate
      },
    }),
  });

  if (!res.ok) {
    const errorText = await res.text();
    return { success: false, message: `Failed to create issue: ${errorText}` };
  }

  const issue = await res.json();
  return {
    success: true,
    issueKey: issue.key
  };
}

export async function fetchLabels(payload) {
  const projectKey = payload?.projectKey || payload.context?.jira?.projectKey || null;
  if (!projectKey) {
    throw new Error("Project Key is required");
  }
  const jql = `project = TAS`;
  const response = await api.asApp().requestJira(route`/rest/api/3/search/jql?jql=${jql}`);
  const data = await response.json();

  // For each issue returned by the search, fetch the full issue details in
  // parallel using the Issue REST API and return an array of parsed JSON
  // issue objects.
  const issueDetailPromises = data.issues.map((issue) => {
    // Use the Issue API which accepts either issue id or key.
    const issueUrl = route`/rest/api/3/issue/${issue.id}`;
    return api.asApp().requestJira(issueUrl)
      .then(res => {
        if (!res.ok) {
          throw new Error(`Failed to fetch issue ${issue.id}: ${res.status} ${res.statusText}`);
        }
        return res.json();
      });
  });
  const consolidatedIssues = await Promise.all(issueDetailPromises);
  return createLabelInvertedIndex(consolidatedIssues);
}

const createLabelInvertedIndex = (data) => {
  let index = {};
  data.forEach(issue => {
    console.log(typeof issue.fields.description?.content);

    issue.fields.labels.forEach(label => {
        const [category, value,...rest] = label.split(":");
        if(category in index) {
          let dupe = index[category];
          if(value in dupe) {
            let newList = [...dupe[value], issue]
            dupe[value] = newList;
          } else {
            dupe[value] = [issue];
          }
          index[category] = dupe;
        } else {
          index[category] = {[value]: [issue]};
        }
    });
  })
  console.log(index);
  return index;
}